import type { INestApplication } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';

const DOCS_PREFIX = '/docs';

/**
 * Swagger UI renders itself with inline scripts and styles, so the default
 * content-security-policy blanks the page. This relaxes script/style for that
 * path only, and still forbids framing.
 */
const docsHelmet = helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "'unsafe-inline'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", 'data:', 'https:'],
      frameAncestors: ["'none'"],
    },
  },
});

/**
 * `crossOriginResourcePolicy` is widened to cross-origin because the dashboard
 * is served from a different origin (Vercel) than this API (Render) — helmet's
 * same-origin default would stop it reading these responses.
 */
const defaultHelmet = helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' },
});

/**
 * Security headers — CSP, nosniff, frame protection, HSTS (security-audit.md #5).
 *
 * The two policies are dispatched exclusively rather than layered: helmet writes
 * the same header names in both, so registering a scoped instance and then a
 * global one would let the global overwrite the scoped values and quietly undo
 * the /docs exception.
 */
export function applySecurityHeaders(app: INestApplication): void {
  app.use((req: Request, res: Response, next: NextFunction) => {
    const isDocs =
      req.path === DOCS_PREFIX || req.path.startsWith(`${DOCS_PREFIX}/`);
    return isDocs ? docsHelmet(req, res, next) : defaultHelmet(req, res, next);
  });
}
