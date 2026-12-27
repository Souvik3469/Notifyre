import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRedis } from '@nestjs-modules/ioredis';
import type Redis from 'ioredis';
import { randomBytes } from 'crypto';
import * as bcrypt from 'bcrypt';
import { prisma, type User } from '@notifyre/database';
import {
  BreachedPasswordError,
  DuplicateError,
  ForbiddenError,
  InvalidCredentialsError,
  UnauthorizedError,
  UnprocessableError,
} from '../../common/errors';
import { authFailureCacheKey } from '../../common/guards/auth-rate-limit.guard';
import { isUniqueViolation } from '../../common/prisma-errors';
import {
  SESSION_TTL_SECONDS,
  activeProjectKey,
} from '../../common/guards/session.guard';
import { PwnedPasswordService } from './pwned-password.service';
import type { SignupDto } from './dto/signup.dto';
import type { LoginDto } from './dto/login.dto';

const BCRYPT_ROUNDS = 12;
const GOOGLE_OAUTH_STATE_TTL_SECONDS = 600; // 10 min — long enough for a real consent flow
const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GOOGLE_USERINFO_URL = 'https://www.googleapis.com/oauth2/v3/userinfo';

interface GoogleTokenResponse {
  access_token: string;
}

interface GoogleUserInfo {
  email?: string;
  email_verified?: boolean;
  name?: string;
}

function googleOauthStateKey(state: string): string {
  return `oauth:google:state:${state}`;
}

function toPublicUser(user: User) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    emailVerified: user.emailVerified,
  };
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    @InjectRedis() private readonly redis: Redis,
    private readonly configService: ConfigService,
    private readonly pwnedPasswords: PwnedPasswordService,
  ) {}

  async signup(dto: SignupDto) {
    const existing = await prisma.user.findUnique({
      where: { email: dto.email },
    });
    if (existing)
      throw new DuplicateError('An account with this email already exists');

    // After the duplicate check on purpose: a taken email answers exactly as it did before
    // (security-audit.md #4 is accepted risk, and this must not change what signup reveals).
    if (await this.pwnedPasswords.isPwned(dto.password))
      throw new BreachedPasswordError();

    const passwordHash = await bcrypt.hash(dto.password, BCRYPT_ROUNDS);
    let user: User;
    try {
      user = await prisma.user.create({
        data: { email: dto.email, name: dto.name, passwordHash },
      });
    } catch (err) {
      // Two signups for one address can both pass the check above; the unique index
      // on email refuses the second. Give it the same 409 the check would have.
      if (isUniqueViolation(err)) {
        throw new DuplicateError('An account with this email already exists');
      }
      throw err;
    }

    const token = await this.createSession(user.id);
    return { token, user: toPublicUser(user) };
  }

  async login(dto: LoginDto, ip: string) {
    const user = await prisma.user.findUnique({ where: { email: dto.email } });
    const passwordMatches = user
      ? await bcrypt.compare(dto.password, user.passwordHash)
      : false;

    // AuthRateLimitGuard already counted this attempt before it reached here, so a
    // failure needs no extra bookkeeping. A success clears the count.
    if (!user || !passwordMatches) {
      throw new InvalidCredentialsError();
    }

    await this.redis.del(authFailureCacheKey(ip));
    const token = await this.createSession(user.id);
    return { token, user: toPublicUser(user) };
  }

  async getGoogleAuthUrl(): Promise<string> {
    const clientId = this.configService.get<string>('google.clientId');
    const callbackUrl = this.configService.get<string>('google.callbackUrl');
    if (!clientId || !callbackUrl) {
      throw new UnprocessableError('Google login is not configured');
    }

    // One-time-use, short-lived — verified and deleted in handleGoogleCallback(). Prevents a
    // forged callback request from completing a login without having gone through Google first.
    const state = randomBytes(24).toString('hex');
    await this.redis.set(
      googleOauthStateKey(state),
      '1',
      'EX',
      GOOGLE_OAUTH_STATE_TTL_SECONDS,
    );

    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: callbackUrl,
      response_type: 'code',
      scope: 'openid email profile',
      state,
      prompt: 'select_account',
    });
    return `${GOOGLE_AUTH_URL}?${params.toString()}`;
  }

  async handleGoogleCallback(code: string, state: string) {
    const stateKey = googleOauthStateKey(state);
    const stateValid = await this.redis.get(stateKey);
    if (!stateValid) {
      this.logger.warn(
        'Google OAuth callback: state token missing/expired/already used',
      );
      throw new UnauthorizedError('Invalid or expired login attempt');
    }
    await this.redis.del(stateKey);

    const clientId = this.configService.get<string>('google.clientId');
    const clientSecret = this.configService.get<string>('google.clientSecret');
    const callbackUrl = this.configService.get<string>('google.callbackUrl');
    if (!clientId || !clientSecret || !callbackUrl) {
      throw new UnprocessableError('Google login is not configured');
    }

    const tokenResponse = await fetch(GOOGLE_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: callbackUrl,
        grant_type: 'authorization_code',
      }),
    });
    if (!tokenResponse.ok) {
      // Google's token-endpoint error body is the standard OAuth2 {error, error_description}
      // shape (e.g. "redirect_uri_mismatch", "invalid_grant") — safe to log verbatim, it never
      // contains our client_secret or a real access token. redirect_uri is logged too since a
      // mismatch between this and what's registered in Google Cloud Console is the single most
      // common cause of a token-exchange failure in a freshly deployed environment.
      const errorBody = await tokenResponse
        .text()
        .catch(() => '<unreadable body>');
      this.logger.error(
        `Google OAuth token exchange failed: HTTP ${tokenResponse.status}, redirect_uri=${callbackUrl}, body=${errorBody}`,
      );
      throw new UnauthorizedError('Google sign-in failed');
    }
    const tokens = (await tokenResponse.json()) as GoogleTokenResponse;

    const profileResponse = await fetch(GOOGLE_USERINFO_URL, {
      headers: { Authorization: `Bearer ${tokens.access_token}` },
    });
    if (!profileResponse.ok) {
      const errorBody = await profileResponse
        .text()
        .catch(() => '<unreadable body>');
      this.logger.error(
        `Google userinfo fetch failed: HTTP ${profileResponse.status}, body=${errorBody}`,
      );
      throw new UnauthorizedError('Google sign-in failed');
    }
    const profile = (await profileResponse.json()) as GoogleUserInfo;

    // Google returns email_verified: false for a small minority of account types (e.g. an
    // unverified custom-domain Workspace address) — trusting it to auto-link/auto-create an
    // account without independent verification would be a real account-takeover vector.
    if (!profile.email || !profile.email_verified) {
      this.logger.warn(
        'Google OAuth callback: profile email missing or not verified by Google',
      );
      throw new UnprocessableError('Google account email is not verified');
    }

    let user = await prisma.user.findUnique({
      where: { email: profile.email },
    });
    if (!user) {
      user = await prisma.user.create({
        data: {
          email: profile.email,
          name: profile.name ?? profile.email.split('@')[0],
          // Deliberately not a valid bcrypt hash — bcrypt.compare() safely returns false against
          // it for any password attempt, so this account can only ever authenticate via Google
          // (setting a real password later isn't built yet, same "parked" category as
          // forgot-password).
          passwordHash: `oauth-google:${randomBytes(32).toString('hex')}`,
          emailVerified: true,
        },
      });
    }
    // Existing account, password-based or otherwise: auto-link by email. Google has already
    // verified ownership of this address via its own OAuth flow — that's a strong enough signal,
    // consistent with how most products handle a Google login matching an existing account.

    const token = await this.createSession(user.id);
    return { token, user: toPublicUser(user) };
  }

  async logout(token: string): Promise<void> {
    await this.redis.del(`session:${token}`, activeProjectKey(token));
  }

  async listProjects(user: User) {
    return prisma.project.findMany({
      where: { ownerId: user.id },
      orderBy: { createdAt: 'asc' },
      select: { id: true, name: true, mode: true },
    });
  }

  async me(user: User, token: string | undefined) {
    // SessionGuard already rejects a request with no valid cookie before this ever runs — this
    // check only exists so TypeScript can see the case is handled, not because it's reachable.
    if (!token) throw new UnauthorizedError('Not logged in');

    const projects = await this.listProjects(user);
    const activeId = await this.redis.get(activeProjectKey(token));
    const project =
      (activeId && projects.find((p) => p.id === activeId)) ||
      projects[0] ||
      null;
    return { user: toPublicUser(user), project, projects };
  }

  async switchProject(
    user: User,
    token: string | undefined,
    projectId: string,
  ) {
    if (!token) throw new UnauthorizedError('Not logged in');

    const project = await prisma.project.findUnique({
      where: { id: projectId },
    });
    if (!project || project.ownerId !== user.id) {
      throw new ForbiddenError("You don't have access to that project");
    }
    await this.redis.set(
      activeProjectKey(token),
      projectId,
      'EX',
      SESSION_TTL_SECONDS,
    );
    return this.me(user, token);
  }

  private async createSession(userId: string): Promise<string> {
    const token = randomBytes(32).toString('hex');
    await this.redis.set(`session:${token}`, userId, 'EX', SESSION_TTL_SECONDS);
    return token;
  }
}
