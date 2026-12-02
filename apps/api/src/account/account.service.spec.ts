import { ConflictError } from '../common/exceptions/conflict-error';
import { CredentialsError } from '../common/exceptions/credentials-error';
import type { CredentialsClient } from '../auth/credentials.client';
import type { AccountRepository } from './account.repository';
import { AccountService } from './account.service';
import { sha256 } from './hashing';

const key = 'A'.repeat(43) + '=';
const wrapped = 'B'.repeat(96);
const registration = {
  email: 'ada@example.com',
  inviteCode: 'invite',
  authHash: key,
  kdfVersion: 1,
  wrappedDataKey: wrapped,
  recoveryWrappedDataKey: wrapped,
  recoveryProof: key,
};

describe('AccountService', () => {
  let account: Record<string, jest.Mock>;
  let credentials: Record<string, jest.Mock>;
  let service: AccountService;

  beforeEach(() => {
    account = {
      updateInviteToUsed: jest.fn().mockResolvedValue(true),
      updateInviteToUnused: jest.fn(),
      createVault: jest.fn(),
      deleteUser: jest.fn(),
      updateVaultRecovery: jest.fn(),
    };
    credentials = {
      createCredentialUser: jest.fn().mockResolvedValue('user-1'),
      verifyAuthHash: jest.fn(),
    };
    service = new AccountService(
      account as unknown as AccountRepository,
      credentials as unknown as CredentialsClient,
    );
  });

  it('refuses an unknown or used invite without creating a user', async () => {
    account.updateInviteToUsed.mockResolvedValue(false);

    await expect(service.register(registration)).rejects.toBeInstanceOf(
      CredentialsError,
    );
    expect(credentials.createCredentialUser).not.toHaveBeenCalled();
  });

  it('gives the invite back when the email is taken', async () => {
    credentials.createCredentialUser.mockResolvedValue(null);

    await expect(service.register(registration)).rejects.toBeInstanceOf(
      ConflictError,
    );
    expect(account.updateInviteToUnused).toHaveBeenCalled();
    expect(account.deleteUser).not.toHaveBeenCalled();
  });

  it('removes the half-made user and gives the invite back when the vault fails', async () => {
    account.createVault.mockRejectedValue(new Error('db down'));

    await expect(service.register(registration)).rejects.toThrow('db down');
    expect(account.deleteUser).toHaveBeenCalledWith('user-1');
    expect(account.updateInviteToUnused).toHaveBeenCalled();
  });

  it('replaces the Recovery Key only with the right password', async () => {
    credentials.verifyAuthHash.mockResolvedValue(false);
    const input = {
      authHash: key,
      recoveryWrappedDataKey: wrapped,
      recoveryProof: key,
    };

    await expect(
      service.replaceRecoveryKey('user-1', input),
    ).rejects.toBeInstanceOf(CredentialsError);
    expect(account.updateVaultRecovery).not.toHaveBeenCalled();

    credentials.verifyAuthHash.mockResolvedValue(true);
    await service.replaceRecoveryKey('user-1', input);
    expect(account.updateVaultRecovery).toHaveBeenCalledWith('user-1', {
      recoveryWrappedDataKey: wrapped,
      recoveryProofHash: sha256(key),
    });
  });
});
