import { Inject, Injectable } from '@nestjs/common';
import { AUTH } from './auth.tokens';
import type { Auth } from './better-auth';

// Better Auth's own account primitives, for the flows it cannot run itself
// because they must also re-wrap the Data Key (ADR 0004). The "password"
// throughout is the app's Auth Hash, never the user's password.
@Injectable()
export class CredentialsClient {
  constructor(@Inject(AUTH) private readonly auth: Pick<Auth, '$context'>) {}

  async findUserIdByEmail(email: string): Promise<string | null> {
    const ctx = await this.auth.$context;
    const found = await ctx.internalAdapter.findUserByEmail(email);
    return found?.user.id ?? null;
  }

  // Null when the email is taken.
  async createCredentialUser(
    email: string,
    authHash: string,
  ): Promise<string | null> {
    const ctx = await this.auth.$context;
    if (await ctx.internalAdapter.findUserByEmail(email)) return null;
    const user = await ctx.internalAdapter.createUser(
      {
        email,
        name: '',
        emailVerified: false,
      },
      { method: 'email-password' },
    );
    await ctx.internalAdapter.linkAccount({
      userId: user.id,
      providerId: 'credential',
      accountId: user.id,
      password: await ctx.password.hash(authHash),
    });
    return user.id;
  }

  async verifyAuthHash(userId: string, authHash: string): Promise<boolean> {
    const ctx = await this.auth.$context;
    const accounts = await ctx.internalAdapter.findAccounts(userId);
    const hash = accounts.find(
      (account) => account.providerId === 'credential',
    )?.password;
    if (!hash) return false;
    return ctx.password.verify({ hash, password: authHash });
  }

  // Better Auth's scrypt hash, for writing next to the re-wrapped Data Key.
  async hashAuthHash(authHash: string): Promise<string> {
    const ctx = await this.auth.$context;
    return ctx.password.hash(authHash);
  }

  async deleteUserSessions(userId: string): Promise<void> {
    const ctx = await this.auth.$context;
    await ctx.internalAdapter.deleteUserSessions(userId);
  }
}
