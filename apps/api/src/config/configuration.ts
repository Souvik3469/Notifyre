export const configuration = () => ({
  nodeEnv: process.env.NODE_ENV ?? 'development',
  nodeRole: process.env.NODE_ROLE ?? 'all',
  api: {
    port: parseInt(process.env.API_PORT ?? '3001', 10),
    secret: process.env.API_KEY_SECRET ?? '',
    corsOrigins: (process.env.CORS_ORIGINS ?? 'http://localhost:3000').split(
      ',',
    ),
  },
  database: {
    url: process.env.DATABASE_URL ?? '',
  },
  redis: {
    url: process.env.REDIS_URL ?? 'redis://localhost:6379',
  },
  jwt: {
    secret: process.env.JWT_SECRET ?? '',
    expiresIn: process.env.JWT_EXPIRES_IN ?? '1h',
  },
  session: {
    secret: process.env.SESSION_SECRET ?? '',
  },
  resend: {
    apiKey: process.env.RESEND_API_KEY ?? '',
    fromEmail: process.env.RESEND_FROM_EMAIL ?? '',
  },
  google: {
    clientId: process.env.GOOGLE_CLIENT_ID ?? '',
    clientSecret: process.env.GOOGLE_CLIENT_SECRET ?? '',
    callbackUrl: process.env.GOOGLE_CALLBACK_URL ?? '',
  },
  dashboardUrl: process.env.DASHBOARD_URL ?? 'http://localhost:3000',
});

export type AppConfig = ReturnType<typeof configuration>;
