import sodium from 'react-native-libsodium';

import { formatRecoveryKey, parseRecoveryKey } from './recovery-key-format';

// The key hierarchy of ADR 0004. Nothing here talks to the network.
//
//   password ──Argon2id──▶ Master Key ─┬─▶ Auth Hash (sent as the "password")
//                                      └─▶ Wrapping Key ─┐
//   Recovery Key ─┬─▶ Recovery Wrapping Key ─────────────┼─▶ wraps the Data Key
//                 └─▶ Recovery Proof (sent, stored hashed)
//   Data Key ──XChaCha20-Poly1305──▶ every Encrypted Record

export const KDF_VERSION = 1;

// Argon2id, 3 passes over 64 MiB: Bitwarden's default, about a second on a
// mid-range phone. A new version needs new parameters here and an upgrade on
// sign-in, never a change to these.
const KDF_PARAMS: Record<number, { opsLimit: number; memLimit: number }> = {
  1: { opsLimit: 3, memLimit: 64 * 1024 * 1024 },
};

const KEY_BYTES = 32;

export interface PasswordKeys {
  authHash: string;
  wrappingKey: Uint8Array;
}

export interface RecoveryKeys {
  recoveryProof: string;
  wrappingKey: Uint8Array;
}

export interface NewVault {
  dataKey: Uint8Array;
  // Shown to the user once; never stored or sent.
  recoveryKey: string;
  authHash: string;
  kdfVersion: number;
  wrappedDataKey: string;
  recoveryWrappedDataKey: string;
  recoveryProof: string;
}

export async function ready(): Promise<void> {
  await sodium.ready;
}

function toBase64(bytes: Uint8Array): string {
  return sodium.to_base64(bytes, sodium.base64_variants.ORIGINAL);
}

function fromBase64(text: string): Uint8Array {
  return sodium.from_base64(text, sodium.base64_variants.ORIGINAL);
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

// The email is the salt (as in Bitwarden), so sign-in needs no round trip
// first. Hashing it gives Argon2id the fixed salt length it needs.
export function derivePasswordKeys(
  password: string,
  email: string,
  kdfVersion = KDF_VERSION,
): PasswordKeys {
  const params = KDF_PARAMS[kdfVersion];
  if (!params) throw new Error(`Unknown key derivation version ${kdfVersion}`);
  const salt = sodium.crypto_generichash(
    sodium.crypto_pwhash_SALTBYTES,
    `teresa:${normalizeEmail(email)}`,
    null,
  );
  const masterKey = sodium.crypto_pwhash(
    KEY_BYTES,
    password,
    salt,
    params.opsLimit,
    params.memLimit,
    sodium.crypto_pwhash_ALG_ARGON2ID13,
  );
  return {
    authHash: toBase64(sodium.crypto_kdf_derive_from_key(KEY_BYTES, 1, 'teresaah', masterKey)),
    wrappingKey: sodium.crypto_kdf_derive_from_key(KEY_BYTES, 2, 'teresawk', masterKey),
  };
}

// crypto_kdf contexts are exactly 8 bytes: "teresa" plus the key's initials.
function deriveRecoveryKeys(recoveryKey: Uint8Array): RecoveryKeys {
  return {
    recoveryProof: toBase64(sodium.crypto_kdf_derive_from_key(KEY_BYTES, 1, 'teresarp', recoveryKey)),
    wrappingKey: sodium.crypto_kdf_derive_from_key(KEY_BYTES, 2, 'teresarw', recoveryKey),
  };
}

// Null when the text is not a well-formed Recovery Key.
export function recoveryKeysFromText(text: string): RecoveryKeys | null {
  const bytes = parseRecoveryKey(text, KEY_BYTES);
  return bytes ? deriveRecoveryKeys(bytes) : null;
}

const WRAP_LABEL = 'teresa:data-key';

export function wrapKey(key: Uint8Array, wrappingKey: Uint8Array): string {
  const nonce = sodium.randombytes_buf(sodium.crypto_aead_xchacha20poly1305_ietf_NPUBBYTES);
  const ciphertext = sodium.crypto_aead_xchacha20poly1305_ietf_encrypt(
    key,
    WRAP_LABEL,
    null,
    nonce,
    wrappingKey,
  );
  return toBase64(concat(nonce, ciphertext));
}

// Throws when the wrapping key is wrong (a wrong password or Recovery Key).
export function unwrapKey(wrapped: string, wrappingKey: Uint8Array): Uint8Array {
  const { nonce, ciphertext } = split(fromBase64(wrapped));
  return sodium.crypto_aead_xchacha20poly1305_ietf_decrypt(
    null,
    ciphertext,
    WRAP_LABEL,
    nonce,
    wrappingKey,
  );
}

export interface NewRecoveryKey {
  // Shown to the user once; never stored or sent.
  recoveryKey: string;
  recoveryWrappedDataKey: string;
  recoveryProof: string;
}

// A fresh Recovery Key for an existing Data Key; the old key stops working
// once the server stores this one.
export function createRecoveryKey(dataKey: Uint8Array): NewRecoveryKey {
  const bytes = sodium.randombytes_buf(KEY_BYTES);
  const keys = deriveRecoveryKeys(bytes);
  return {
    recoveryKey: formatRecoveryKey(bytes),
    recoveryWrappedDataKey: wrapKey(dataKey, keys.wrappingKey),
    recoveryProof: keys.recoveryProof,
  };
}

export function createVault(password: string, email: string): NewVault {
  const dataKey = sodium.randombytes_buf(KEY_BYTES);
  const passwordKeys = derivePasswordKeys(password, email);
  return {
    dataKey,
    authHash: passwordKeys.authHash,
    kdfVersion: KDF_VERSION,
    wrappedDataKey: wrapKey(dataKey, passwordKeys.wrappingKey),
    ...createRecoveryKey(dataKey),
  };
}

export interface RecordHeader {
  id: string;
  kind: string;
  schemaVersion: number;
}

// The header is authenticated with the ciphertext, so the server cannot pass
// off one record's contents as another's, or as a different kind.
function recordLabel(header: RecordHeader): string {
  return `teresa:record:${header.id}:${header.kind}:${header.schemaVersion}`;
}

export function encryptRecord(dataKey: Uint8Array, header: RecordHeader, data: unknown): string {
  const nonce = sodium.randombytes_buf(sodium.crypto_aead_xchacha20poly1305_ietf_NPUBBYTES);
  const ciphertext = sodium.crypto_aead_xchacha20poly1305_ietf_encrypt(
    JSON.stringify(data),
    recordLabel(header),
    null,
    nonce,
    dataKey,
  );
  return toBase64(concat(nonce, ciphertext));
}

export function decryptRecord(dataKey: Uint8Array, header: RecordHeader, ciphertext: string): unknown {
  const parts = split(fromBase64(ciphertext));
  const plaintext = sodium.crypto_aead_xchacha20poly1305_ietf_decrypt(
    null,
    parts.ciphertext,
    recordLabel(header),
    parts.nonce,
    dataKey,
  );
  return JSON.parse(sodium.to_string(plaintext));
}

export function keyToText(key: Uint8Array): string {
  return toBase64(key);
}

export function keyFromText(text: string): Uint8Array {
  return fromBase64(text);
}

function concat(a: Uint8Array, b: Uint8Array): Uint8Array {
  const out = new Uint8Array(a.length + b.length);
  out.set(a);
  out.set(b, a.length);
  return out;
}

function split(bytes: Uint8Array): { nonce: Uint8Array; ciphertext: Uint8Array } {
  const nonceBytes = sodium.crypto_aead_xchacha20poly1305_ietf_NPUBBYTES;
  return { nonce: bytes.subarray(0, nonceBytes), ciphertext: bytes.subarray(nonceBytes) };
}
