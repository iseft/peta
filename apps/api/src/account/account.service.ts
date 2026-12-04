import { Injectable } from '@nestjs/common';
import type {
  ChangePasswordDTO,
  RecoveryFinishDTO,
  RecoveryStartDTO,
  RecoveryStartResultDTO,
  RegisterDTO,
  ReplaceRecoveryKeyDTO,
  VaultDTO,
} from '@teresa/shared';
import type { Vault } from '@db';
import { CredentialsClient } from '../auth/credentials.client';
import { ConflictError } from '../common/exceptions/conflict-error';
import { CredentialsError } from '../common/exceptions/credentials-error';
import { NotFoundError } from '../common/exceptions/not-found-error';
import { AccountRepository } from './account.repository';
import { matchesSha256, sha256 } from './hashing';

// Accounts with end-to-end encryption (ADR 0004). The server stores only
// hashes and wrapped keys; every flow that changes the password also stores
// the Data Key re-wrapped under the new one.
@Injectable()
export class AccountService {
  constructor(
    private readonly account: AccountRepository,
    private readonly credentials: CredentialsClient,
  ) {}

  // The app signs in through Better Auth afterwards.
  async register(input: RegisterDTO): Promise<void> {
    const inviteCodeHash = sha256(input.inviteCode);
    if (!(await this.account.updateInviteToUsed(inviteCodeHash))) {
      throw new CredentialsError('This invite is not valid');
    }

    let userId: string | null = null;
    try {
      userId = await this.credentials.createCredentialUser(
        input.email,
        input.authHash,
      );
      if (!userId) throw new ConflictError('This email is already registered');
      await this.account.createVault(
        {
          userId,
          kdfVersion: input.kdfVersion,
          wrappedDataKey: input.wrappedDataKey,
          recoveryWrappedDataKey: input.recoveryWrappedDataKey,
          recoveryProofHash: sha256(input.recoveryProof),
        },
        inviteCodeHash,
      );
    } catch (error) {
      if (userId) await this.account.deleteUser(userId);
      await this.account.updateInviteToUnused(inviteCodeHash);
      throw error;
    }
  }

  async getVault(userId: string): Promise<VaultDTO> {
    const vault = await this.account.findVault(userId);
    if (!vault) throw new NotFoundError('Vault not found');
    return {
      kdfVersion: vault.kdfVersion,
      wrappedDataKey: vault.wrappedDataKey,
    };
  }

  async changePassword(
    userId: string,
    input: ChangePasswordDTO,
  ): Promise<void> {
    const vault = await this.account.findVault(userId);
    const valid =
      vault !== null &&
      (await this.credentials.verifyAuthHash(userId, input.currentAuthHash));
    if (!valid) throw new CredentialsError('The current password is wrong');

    await this.account.updateCredentialsAndVault(
      userId,
      await this.credentials.hashAuthHash(input.newAuthHash),
      { kdfVersion: vault.kdfVersion, wrappedDataKey: input.wrappedDataKey },
    );
    await this.credentials.deleteUserSessions(userId);
  }

  async replaceRecoveryKey(
    userId: string,
    input: ReplaceRecoveryKeyDTO,
  ): Promise<void> {
    if (!(await this.credentials.verifyAuthHash(userId, input.authHash))) {
      throw new CredentialsError('The password is wrong');
    }
    await this.account.updateVaultRecovery(userId, {
      recoveryWrappedDataKey: input.recoveryWrappedDataKey,
      recoveryProofHash: sha256(input.recoveryProof),
    });
  }

  async startRecovery(
    input: RecoveryStartDTO,
  ): Promise<RecoveryStartResultDTO> {
    const { vault } = await this.requireRecoveryProof(input);
    return { recoveryWrappedDataKey: vault.recoveryWrappedDataKey };
  }

  async finishRecovery(input: RecoveryFinishDTO): Promise<void> {
    const { userId } = await this.requireRecoveryProof(input);
    await this.account.updateCredentialsAndVault(
      userId,
      await this.credentials.hashAuthHash(input.newAuthHash),
      { kdfVersion: input.kdfVersion, wrappedDataKey: input.wrappedDataKey },
    );
    await this.credentials.deleteUserSessions(userId);
  }

  async deleteAccount(userId: string): Promise<void> {
    await this.account.deleteUser(userId);
  }

  private async requireRecoveryProof(
    input: RecoveryStartDTO,
  ): Promise<{ userId: string; vault: Vault }> {
    const userId = await this.credentials.findUserIdByEmail(input.email);
    const vault = userId ? await this.account.findVault(userId) : null;
    if (
      !userId ||
      !vault ||
      !matchesSha256(input.recoveryProof, vault.recoveryProofHash)
    ) {
      throw new CredentialsError('The email or Recovery Key is wrong');
    }
    return { userId, vault };
  }
}
