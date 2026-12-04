import {
  vaultSchema,
  registerSchema,
  recoveryStartSchema,
  writeRecordSchema,
} from '@teresa/shared';

import { formatRecoveryKey, parseRecoveryKey } from './recovery-key-format';
import {
  createRecoveryKey,
  createVault,
  decryptRecord,
  derivePasswordKeys,
  encryptRecord,
  ready,
  recoveryKeysFromText,
  unwrapKey,
} from './vault-crypto';

const email = 'Ada@Example.com';
const password = 'correct horse battery staple';

describe('vault crypto', () => {
  beforeAll(ready);

  it('unwraps the Data Key with the password it was created with', () => {
    const vault = createVault(password, email);
    const keys = derivePasswordKeys(password, 'ada@example.com ');

    expect(keys.authHash).toBe(vault.authHash);
    expect(unwrapKey(vault.wrappedDataKey, keys.wrappingKey)).toEqual(vault.dataKey);
  });

  it('refuses a wrong password', () => {
    const vault = createVault(password, email);
    const keys = derivePasswordKeys('wrong password', email);

    expect(keys.authHash).not.toBe(vault.authHash);
    expect(() => unwrapKey(vault.wrappedDataKey, keys.wrappingKey)).toThrow();
  });

  it('unwraps the Data Key with the Recovery Key, typed back sloppily', () => {
    const vault = createVault(password, email);
    const typed = vault.recoveryKey.toLowerCase().replace(/-/g, ' ').replace(/0/g, 'o');
    const keys = recoveryKeysFromText(typed)!;

    expect(keys.recoveryProof).toBe(vault.recoveryProof);
    expect(unwrapKey(vault.recoveryWrappedDataKey, keys.wrappingKey)).toEqual(vault.dataKey);
  });

  it('never sends the password or the Data Key', () => {
    const vault = createVault(password, email);
    const sent = JSON.stringify({ ...vault, dataKey: undefined, recoveryKey: undefined });

    expect(sent).not.toContain(password);
    expect(registerSchema.safeParse({ ...vault, email, inviteCode: 'x' }).success).toBe(true);
    expect(vaultSchema.safeParse(vault).success).toBe(true);
    expect(recoveryStartSchema.safeParse({ email, recoveryProof: vault.recoveryProof }).success).toBe(true);
  });

  it('round-trips a record and binds it to its id and kind', () => {
    const { dataKey } = createVault(password, email);
    const header = { id: '6f1c7a52-8a43-4c1e-9e57-0a4f0f6d2b11', kind: 'budgetItem', schemaVersion: 1 };
    const ciphertext = encryptRecord(dataKey, header, { amountMinor: 1234 });

    expect(writeRecordSchema.safeParse({ ...header, ciphertext }).success).toBe(true);
    expect(decryptRecord(dataKey, header, ciphertext)).toEqual({ amountMinor: 1234 });
    expect(() => decryptRecord(dataKey, { ...header, kind: 'profile' }, ciphertext)).toThrow();
    expect(() =>
      decryptRecord(dataKey, { ...header, id: '00000000-0000-4000-8000-000000000000' }, ciphertext),
    ).toThrow();
  });
});

describe('createRecoveryKey', () => {
  beforeAll(ready);

  it('wraps the same Data Key under a new key and retires nothing locally', () => {
    const vault = createVault(password, email);
    const fresh = createRecoveryKey(vault.dataKey);
    const keys = recoveryKeysFromText(fresh.recoveryKey)!;

    expect(fresh.recoveryKey).not.toBe(vault.recoveryKey);
    expect(keys.recoveryProof).toBe(fresh.recoveryProof);
    expect(unwrapKey(fresh.recoveryWrappedDataKey, keys.wrappingKey)).toEqual(vault.dataKey);
    expect(() => unwrapKey(fresh.recoveryWrappedDataKey, recoveryKeysFromText(vault.recoveryKey)!.wrappingKey)).toThrow();
  });
});

describe('Recovery Key format', () => {
  it('round-trips 32 bytes as 13 groups', () => {
    const bytes = Uint8Array.from({ length: 32 }, (_, i) => (i * 37 + 11) & 0xff);
    const text = formatRecoveryKey(bytes);

    expect(text.split('-')).toHaveLength(13);
    expect(parseRecoveryKey(text)).toEqual(bytes);
  });

  it('rejects text of the wrong length or with stray characters', () => {
    expect(parseRecoveryKey('ABCD-EFGH')).toBeNull();
    expect(parseRecoveryKey('!'.repeat(52))).toBeNull();
  });
});
