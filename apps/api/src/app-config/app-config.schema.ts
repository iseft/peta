import { z } from 'zod';

// Kept apart from the module because importing that one validates `process.env`
// as a side effect, so a test that only wants the schema would boot the whole
// config.
//
// This schema strips every key it does not declare, so a variable missing from
// it reads as unset however carefully it was deployed.

export const appConfigSchema = z.object({
  PORT: z.coerce.number().default(3000),
  DATABASE_URL: z.string().min(1),
  BETTER_AUTH_SECRET: z.string().min(32),
  BETTER_AUTH_URL: z.url(),
  // ECB reference rates (Frankfurter API); overridable for tests.
  FX_API_URL: z.url().default('https://api.frankfurter.dev/v1'),
  // Shown on the privacy and account-deletion pages Google Play links to.
  SUPPORT_EMAIL: z.email().optional(),
  // Injected by Railway.
  RAILWAY_ENVIRONMENT_NAME: z.string().optional(),
});
