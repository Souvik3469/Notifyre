import { AuthController } from './auth.controller';
import { UnauthorizedError } from '../../common/errors';

// Every other controller in this codebase is thin enough (validate -> delegate -> return) to
// leave untested and rely on e2e coverage instead (see coding.md). This one earns its own spec:
// the Google OAuth routes contain real branching logic (success vs. cancelled vs. failed ->
// three different redirect targets), entirely inside the controller, and a wrong redirect target
// here already shipped once (redirecting to "/" instead of "/notifications" on success, which
// landed a freshly-logged-in user back on the public landing page's own "Log in" CTA).
describe('AuthController (Google OAuth redirects)', () => {
  let authService: { handleGoogleCallback: jest.Mock; getGoogleAuthUrl: jest.Mock };
  let configService: { get: jest.Mock };
  let controller: AuthController;
  let res: { redirect: jest.Mock; cookie: jest.Mock };

  beforeEach(() => {
    authService = {
      handleGoogleCallback: jest.fn(),
      getGoogleAuthUrl: jest.fn(),
    };
    configService = {
      get: jest.fn((key: string) =>
        key === 'dashboardUrl' ? 'http://localhost:3000' : undefined,
      ),
    };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    controller = new AuthController(authService as any, configService as any);
    res = { redirect: jest.fn(), cookie: jest.fn() };
  });

  describe('googleLogin', () => {
    it('redirects to the Google-provided URL when configured', async () => {
      authService.getGoogleAuthUrl.mockResolvedValue('https://accounts.google.com/o/oauth2/v2/auth?x=1');
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await controller.googleLogin(res as any);
      expect(res.redirect).toHaveBeenCalledWith('https://accounts.google.com/o/oauth2/v2/auth?x=1');
    });

    it('redirects to the dashboard login with an error when not configured', async () => {
      authService.getGoogleAuthUrl.mockRejectedValue(new Error('not configured'));
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await controller.googleLogin(res as any);
      expect(res.redirect).toHaveBeenCalledWith(
        'http://localhost:3000/login?error=google_not_configured',
      );
    });
  });

  describe('googleCallback', () => {
    it('redirects into the app (/notifications), not the bare dashboard root, on success', async () => {
      authService.handleGoogleCallback.mockResolvedValue({ token: 'session-token' });
      await controller.googleCallback(
        'auth-code',
        'state-token',
        undefined,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        res as any,
      );
      expect(res.redirect).toHaveBeenCalledWith('http://localhost:3000/notifications');
      expect(res.redirect).not.toHaveBeenCalledWith('http://localhost:3000');
      expect(res.redirect).not.toHaveBeenCalledWith('http://localhost:3000/');
    });

    it('redirects to the dashboard login with google_cancelled when code/state are missing', async () => {
      await controller.googleCallback(
        undefined,
        undefined,
        undefined,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        res as any,
      );
      expect(res.redirect).toHaveBeenCalledWith(
        'http://localhost:3000/login?error=google_cancelled',
      );
      expect(authService.handleGoogleCallback).not.toHaveBeenCalled();
    });

    it('redirects to the dashboard login with google_cancelled when Google reports an error', async () => {
      await controller.googleCallback(
        undefined,
        undefined,
        'access_denied',
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        res as any,
      );
      expect(res.redirect).toHaveBeenCalledWith(
        'http://localhost:3000/login?error=google_cancelled',
      );
    });

    it('redirects to the dashboard login with the lowercased error code on a known failure', async () => {
      authService.handleGoogleCallback.mockRejectedValue(
        new UnauthorizedError('Email not verified by Google'),
      );
      await controller.googleCallback(
        'auth-code',
        'state-token',
        undefined,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        res as any,
      );
      expect(res.redirect).toHaveBeenCalledWith(
        'http://localhost:3000/login?error=unauthorized',
      );
    });

    it('falls back to a generic error code for an unexpected failure', async () => {
      authService.handleGoogleCallback.mockRejectedValue(new Error('boom'));
      await controller.googleCallback(
        'auth-code',
        'state-token',
        undefined,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        res as any,
      );
      expect(res.redirect).toHaveBeenCalledWith(
        'http://localhost:3000/login?error=google_auth_failed',
      );
    });
  });
});
