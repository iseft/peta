import { expo } from '@better-auth/expo';
import { betterAuth } from 'better-auth';
import { prismaAdapter } from 'better-auth/adapters/prisma';
import { toNodeHandler } from 'better-auth/node';
import type { PrismaClient } from '@db';

// The only file that loads Better Auth (an ES module), so unit tests that
// mock what it provides never have to load it.

export interface AuthOptions {
  secret: string;
  baseURL: string;
}

// Every endpoint that would change the password or email without the app
// re-wrapping the Data Key: those go through AccountController instead
// (ADR 0004). Sign-up is closed too: it needs an Invite.
const DISABLED_PATHS = [
  '/change-password',
  '/set-password',
  '/request-password-reset',
  '/reset-password',
  '/forget-password',
  '/change-email',
  '/update-user',
  '/delete-user',
];

export function createAuth(prisma: PrismaClient, options: AuthOptions) {
  return betterAuth({
    secret: options.secret,
    baseURL: options.baseURL,
    basePath: '/api/auth',
    database: prismaAdapter(prisma, { provider: 'postgresql' }),
    emailAndPassword: {
      enabled: true,
      disableSignUp: true,
      // The "password" is the app's base64 Auth Hash, always 44 characters.
      minPasswordLength: 44,
      maxPasswordLength: 44,
    },
    disabledPaths: DISABLED_PATHS,
    trustedOrigins: ['teresa://'],
    rateLimit: { enabled: true },
    plugins: [expo()],
  });
}

export type Auth = ReturnType<typeof createAuth>;

export function createAuthHandler(auth: Auth) {
  return toNodeHandler(auth);
}
