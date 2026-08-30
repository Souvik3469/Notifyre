import {
  Controller,
  Post,
  Get,
  Body,
  Query,
  Req,
  Res,
  UseGuards,
  UsePipes,
  ValidationPipe,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiTags, ApiOperation, ApiSecurity } from '@nestjs/swagger';
import type { CookieOptions, Request, Response } from 'express';
import type { User } from '@notifyre/database';
import { AppException } from '../../common/errors';
import { AuthRateLimitGuard } from '../../common/guards/auth-rate-limit.guard';
import { IpRateLimitGuard } from '../../common/guards/ip-rate-limit.guard';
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
import { GoogleCallbackDto } from './dto/google-callback.dto';

@ApiTags('Auth')
@Controller('v1/auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly configService: ConfigService,
  ) {}

  @Post('signup')
  @UseGuards(IpRateLimitGuard)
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
  @UseGuards(AuthRateLimitGuard)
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
  // Overrides the global ValidationPipe's forbidNonWhitelisted for this one route: Google's real
  // callback carries extra query params beyond code/state/error (iss, scope, authuser, prompt —
  // discovered against a real Google account, not guessable from the OAuth2 spec alone), and this
  // is the one endpoint whose query string comes from a third party we don't control the shape
  // of. whitelist still strips them; forbidNonWhitelisted: false just means it no longer 400s
  // instead of stripping.
  @UsePipes(new ValidationPipe({ whitelist: true, transform: true }))
  async googleCallback(
    @Query() query: GoogleCallbackDto,
    @Res() res: Response,
  ) {
    if (query.error || !query.code || !query.state) {
      res.redirect(this.dashboardLoginError('google_cancelled'));
      return;
    }

    try {
      const { token } = await this.authService.handleGoogleCallback(
        query.code,
        query.state,
      );
      this.setSessionCookie(res, token);
      res.redirect(this.configService.get<string>('dashboardUrl') ?? '/');
    } catch (err) {
      const code =
        err instanceof AppException
          ? err.code.toLowerCase()
          : 'google_auth_failed';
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
