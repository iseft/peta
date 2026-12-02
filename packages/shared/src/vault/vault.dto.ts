import { z } from 'zod';

// Request and response bodies for the account, vault and record endpoints.
// Every binary value travels as standard base64 (ADR 0004).

const base64 = (maxLength: number) =>
  z
    .string()
    .max(maxLength)
    .regex(/^[A-Za-z0-9+/]*={0,2}$/, 'Expected base64');

// 32 bytes in base64.
export const key32Schema = base64(44).length(44);

// Nonce followed by ciphertext of a 32-byte key (24 + 32 + 16 bytes).
export const wrappedKeySchema = base64(100).length(96);

export const emailSchema = z.string().trim().toLowerCase().email().max(254);

// Version of the client's key derivation (Argon2id parameters and context
// labels), so they can change later without locking out existing users.
export const kdfVersionSchema = z.number().int().min(1);

export const registerSchema = z.object({
  email: emailSchema,
  inviteCode: z.string().trim().min(1).max(64),
  authHash: key32Schema,
  kdfVersion: kdfVersionSchema,
  wrappedDataKey: wrappedKeySchema,
  recoveryWrappedDataKey: wrappedKeySchema,
  recoveryProof: key32Schema,
});
export type RegisterDTO = z.infer<typeof registerSchema>;

export const vaultSchema = z.object({
  kdfVersion: kdfVersionSchema,
  wrappedDataKey: wrappedKeySchema,
});
export type VaultDTO = z.infer<typeof vaultSchema>;

export const changePasswordSchema = z.object({
  currentAuthHash: key32Schema,
  newAuthHash: key32Schema,
  wrappedDataKey: wrappedKeySchema,
});
export type ChangePasswordDTO = z.infer<typeof changePasswordSchema>;

// Replaces the Recovery Key: the app wraps the Data Key under a new one.
// The current password is required again, so an unlocked phone left lying
// around is not enough to lock its owner out of recovery.
export const replaceRecoveryKeySchema = z.object({
  authHash: key32Schema,
  recoveryWrappedDataKey: wrappedKeySchema,
  recoveryProof: key32Schema,
});
export type ReplaceRecoveryKeyDTO = z.infer<typeof replaceRecoveryKeySchema>;

export const recoveryStartSchema = z.object({
  email: emailSchema,
  recoveryProof: key32Schema,
});
export type RecoveryStartDTO = z.infer<typeof recoveryStartSchema>;

export const recoveryStartResultSchema = z.object({
  recoveryWrappedDataKey: wrappedKeySchema,
});
export type RecoveryStartResultDTO = z.infer<typeof recoveryStartResultSchema>;

export const recoveryFinishSchema = recoveryStartSchema.extend({
  newAuthHash: key32Schema,
  kdfVersion: kdfVersionSchema,
  wrappedDataKey: wrappedKeySchema,
});
export type RecoveryFinishDTO = z.infer<typeof recoveryFinishSchema>;

// 64 KiB of ciphertext per record is far more than any record needs.
export const MAX_RECORD_CIPHERTEXT_LENGTH = 87_384;

export const encryptedRecordSchema = z.object({
  // Chosen by the app, so a record can be referenced before it is saved.
  id: z.uuid(),
  kind: z.string().min(1).max(40),
  schemaVersion: z.number().int().min(1),
  // Nonce followed by XChaCha20-Poly1305 ciphertext.
  ciphertext: base64(MAX_RECORD_CIPHERTEXT_LENGTH).min(56),
  updatedAt: z.iso.datetime(),
});
export type EncryptedRecordDTO = z.infer<typeof encryptedRecordSchema>;

export const writeRecordSchema = encryptedRecordSchema.omit({
  updatedAt: true,
});
export type WriteRecordDTO = z.infer<typeof writeRecordSchema>;

// Applied in one database transaction, so a split Budget Item (ADR 0003)
// never ends up half-written.
export const recordsBatchSchema = z
  .object({
    put: z.array(writeRecordSchema).max(200).default([]),
    delete: z.array(z.uuid()).max(200).default([]),
  })
  .refine((batch) => batch.put.length + batch.delete.length > 0, {
    message: 'Nothing to write',
  });
export type RecordsBatchDTO = z.infer<typeof recordsBatchSchema>;

export const encryptedRecordListSchema = z.array(encryptedRecordSchema);

// Public ECB reference rates: units of each currency per 1 EUR.
export const exchangeRatesSchema = z.object({
  date: z.iso.date(),
  perEuro: z.record(z.string(), z.number().positive()),
});
export type ExchangeRatesDTO = z.infer<typeof exchangeRatesSchema>;
