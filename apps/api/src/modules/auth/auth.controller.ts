import {
  Controller,
  Post,
  Get,
  Body,
  Query,
  Req,
  Res,
  UseGuards,
  HttpCode,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiTags, ApiOperation, ApiSecurity } from '@nestjs/swagger';
import type { CookieOptions, Request, Response } from 'express';
import type { User } from '@notifyre/database';
import { AppException } from '../../common/errors';
import { AuthRateLimitGuard } from '../../common/guards/auth-rate-limit.guard';
import { IpRateLimitGuard } from '../../common/guards/ip-rate-limit.guard';
import { EmailRateLimitGuard } from '../../common/guards/email-rate-limit.guard';
import { RouteIpRateLimit } from '../../common/guards/route-ip-rate-limit.guard';
import {
  SessionGuard,
  SESSION_COOKIE_NAME,
  SESSION_TTL_SECONDS,
  extractSessionToken,
} from '../../common/guards/session.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { AuthService } from './auth.service';
import { SignupDto } from './dto/signup.dto';
import { LoginDto } from './dto/login.dto';
import { SwitchProjectDto } from './dto/switch-project.dto';

@ApiTags('Auth')
@Controller('v1/auth')
export class AuthController {
  private readonly logger = new Logger(AuthController.name);

  constructor(
    private readonly authService: AuthService,
    private readonly configService: ConfigService,
  ) {}

  @Post('signup')
  @UseGuards(IpRateLimitGuard, EmailRateLimitGuard)
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a dashboard account and start a session' })
  async signup(
    @Body() dto: SignupDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { token, user } = await this.authService.signup(dto);
    this.setSessionCookie(res, token);
    return user;
  }

  @Post('login')
  @UseGuards(AuthRateLimitGuard, EmailRateLimitGuard)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Log in and start a session' })
  async login(
    @Body() dto: LoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { token, user } = await this.authService.login(dto, req.ip ?? '');
    this.setSessionCookie(res, token);
    return user;
  }

  @Get('google')
  // Each hit writes a 10-minute CSRF state key to Redis. A person clicks this a handful of
  // times; 30 per 15 minutes leaves room for a shared office IP and stops a flood. Its own
  // counter, never IpRateLimitGuard's: that one is signup's budget (security-audit.md #15).
  @RouteIpRateLimit({
    route: 'google',
    maxRequests: 30,
    windowMs: 15 * 60 * 1000,
  })
  @ApiOperation({ summary: "Redirect to Google's OAuth consent screen" })
  async googleLogin(@Res() res: Response) {
    try {
      const url = await this.authService.getGoogleAuthUrl();
      res.redirect(url);
    } catch {
      res.redirect(this.dashboardLoginError('google_not_configured'));
    }
  }

  @Get('google/callback')
  @ApiOperation({
    summary:
      "Google's OAuth redirect target — completes login, then redirects to the dashboard",
  })
  // Extracting each query param individually (rather than @Query() query: GoogleCallbackDto)
  // is deliberate, not stylistic: the global ValidationPipe's forbidNonWhitelisted runs on
  // *every* @Query()/@Body() whose declared type is a class, including ones added by a
  // method-level @UsePipes — Nest composes pipes, it doesn't let a route override replace the
  // global one. Google's real callback carries extra params beyond code/state/error (iss, scope,
  // authuser, prompt — confirmed against a real account, not guessable from the OAuth2 spec
  // alone), which the whole-object DTO form 400s on regardless of any local pipe. Per-field
  // @Query(key) params typed as plain `string` have metatype String, which ValidationPipe skips
  // entirely (see its toValidate()) — so nothing here whitelist-checks the query string at all,
  // deliberately, since this is the one endpoint whose shape a third party controls.
  async googleCallback(
    @Query('code') code: string | undefined,
    @Query('state') state: string | undefined,
    @Query('error') error: string | undefined,
    @Res() res: Response,
  ) {
    if (error || !code || !state) {
      res.redirect(this.dashboardLoginError('google_cancelled'));
      return;
    }

    try {
      const { token } = await this.authService.handleGoogleCallback(
        code,
        state,
      );
      this.setSessionCookie(res, token);
      // /notifications, not the bare dashboardUrl root: "/" is the public marketing landing page
      // (renders unconditionally, even for a logged-in visitor — see the dashboard's App.tsx), so
      // redirecting there after a successful login would land the user back on a page with its
      // own "Log in" CTA, looking like the login never took effect. Matches exactly where
      // login-page.tsx's own email/password flow navigates on success.
      const dashboardUrl = this.configService.get<string>('dashboardUrl') ?? '';
      res.redirect(`${dashboardUrl}/notifications`);
    } catch (err) {
      const code =
        err instanceof AppException
          ? err.code.toLowerCase()
          : 'google_auth_failed';
      // AppException failures (invalid state, Google rejected the exchange, unverified email)
      // are already logged with full detail inside handleGoogleCallback() itself. Anything else
      // reaching here is genuinely unexpected — log it here too, since it'd otherwise vanish
      // with zero trace (this redirect is the end of the road, nothing rethrows to
      // AllExceptionsFilter).
      if (!(err instanceof AppException)) {
        this.logger.error(
          'Unhandled error in Google OAuth callback',
          err instanceof Error ? err.stack : String(err),
        );
      }
      res.redirect(this.dashboardLoginError(code));
    }
  }

  @Post('logout')
  @UseGuards(SessionGuard)
  @ApiSecurity('session')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'End the current session' })
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const token = extractSessionToken(req);
    if (token) await this.authService.logout(token);
    res.clearCookie(SESSION_COOKIE_NAME, sessionCookieAttributes());
  }

  @Get('me')
  @UseGuards(SessionGuard)
  @ApiSecurity('session')
  @ApiOperation({
    summary:
      'Get the current user, their active project, and every project they own',
  })
  me(@CurrentUser() user: User, @Req() req: Request) {
    const token = extractSessionToken(req);
    return this.authService.me(user, token);
  }

  @Post('switch-project')
  @UseGuards(SessionGuard)
  @ApiSecurity('session')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Switch which owned project is active for this session',
  })
  switchProject(
    @CurrentUser() user: User,
    @Req() req: Request,
    @Body() dto: SwitchProjectDto,
  ) {
    const token = extractSessionToken(req);
    return this.authService.switchProject(user, token, dto.projectId);
  }

  private setSessionCookie(res: Response, token: string): void {
    res.cookie(SESSION_COOKIE_NAME, token, {
      ...sessionCookieAttributes(),
      signed: true,
      maxAge: SESSION_TTL_SECONDS * 1000,
    });
  }

  // Every Google-login failure mode lands the browser back on the dashboard's own /login page
  // with an ?error= code, rather than a raw JSON error body — this whole flow is a sequence of
  // full-page navigations, not XHR calls, so a JSON response would just render as plain text.
  private dashboardLoginError(code: string): string {
    const dashboardUrl = this.configService.get<string>('dashboardUrl') ?? '';
    return `${dashboardUrl}/login?error=${encodeURIComponent(code)}`;
  }
}

// dashboard and api are deployed on unrelated free-tier subdomains (no shared root domain to
// lean on SameSite=Lax with), so production needs SameSite=None — which itself requires Secure.
// Local dev stays Lax/non-Secure since it's plain http://localhost, where Secure cookies never
// get sent at all.
function sessionCookieAttributes(): CookieOptions {
  const isProd = process.env.NODE_ENV === 'production';
  return {
    httpOnly: true,
    secure: isProd,
    sameSite: isProd ? 'none' : 'lax',
    path: '/',
  };
}
