import { Injectable } from '@nestjs/common';
import type { Vault } from '@db';
import { PrismaDbService } from '../prisma-db/prisma-db.service';

export interface VaultKeys {
  kdfVersion: number;
  wrappedDataKey: string;
}

@Injectable()
export class AccountRepository {
  constructor(private readonly prisma: PrismaDbService) {}

  findVault(userId: string): Promise<Vault | null> {
    return this.prisma.vault.findUnique({ where: { userId } });
  }

  // Ties the Invite to the new user in the same write, so an Invite is never
  // used without a vault behind it.
  async createVault(
    vault: Omit<Vault, 'updatedAt'>,
    inviteCodeHash: Uint8Array<ArrayBuffer>,
  ): Promise<void> {
    await this.prisma.$transaction([
      this.prisma.vault.create({ data: vault }),
      this.prisma.invite.update({
        where: { codeHash: inviteCodeHash },
        data: { usedByUserId: vault.userId },
      }),
    ]);
  }

  // The new password hash and the Data Key wrapped under it are written
  // together: one without the other would lock the user out of their data.
  async updateCredentialsAndVault(
    userId: string,
    passwordHash: string,
    keys: VaultKeys,
  ): Promise<void> {
    await this.prisma.$transaction([
      this.prisma.account.updateMany({
        where: { userId, providerId: 'credential' },
        data: { password: passwordHash },
      }),
      this.prisma.vault.update({ where: { userId }, data: keys }),
    ]);
  }

  async updateVaultRecovery(
    userId: string,
    recovery: Pick<Vault, 'recoveryWrappedDataKey' | 'recoveryProofHash'>,
  ): Promise<void> {
    await this.prisma.vault.update({ where: { userId }, data: recovery });
  }

  // Marks an unused Invite as used; false when there is none.
  async updateInviteToUsed(
    codeHash: Uint8Array<ArrayBuffer>,
  ): Promise<boolean> {
    const { count } = await this.prisma.invite.updateMany({
      where: { codeHash, usedAt: null },
      data: { usedAt: new Date() },
    });
    return count === 1;
  }

  async updateInviteToUnused(codeHash: Uint8Array<ArrayBuffer>): Promise<void> {
    await this.prisma.invite.update({
      where: { codeHash },
      data: { usedAt: null, usedByUserId: null },
    });
  }

  async createInvite(codeHash: Uint8Array<ArrayBuffer>): Promise<void> {
    await this.prisma.invite.create({ data: { codeHash } });
  }

  // Cascades to sessions, the vault and every Encrypted Record.
  async deleteUser(userId: string): Promise<void> {
    await this.prisma.user.deleteMany({ where: { id: userId } });
  }
}
