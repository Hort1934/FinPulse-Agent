// Error reporting. Imported first by server/index.js so Sentry is set up before
// Express loads. Does nothing unless SENTRY_DSN is set, so local runs stay quiet.
import 'dotenv/config';
import * as Sentry from '@sentry/node';

export const sentryEnabled = Boolean(process.env.SENTRY_DSN);

if (sentryEnabled) {
  Sentry.init({
    dsn: process.env.SENTRY_DSN,
    environment: process.env.NODE_ENV || 'development',
    sendDefaultPii: false, // no IPs or headers; wallet addresses stay out of reports
    tracesSampleRate: 0,   // errors only: tracing costs memory on the e2-micro
  });
}

export { Sentry };
