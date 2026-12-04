# End-to-end encryption: the server stores ciphertext it cannot read

Teresa is shared by a few invited friends, and nobody but each user may read their finances: not the other users, not whoever runs the server (the operator included), not Railway, not someone holding a database dump. So every value a user enters is encrypted on the phone, and the server only stores and returns ciphertext.

## Keys

- **Master Key**: Argon2id (3 passes, 64 MiB) over the password, salted with a hash of the email. It never leaves the phone.
- **Auth Hash**: derived from the Master Key and sent to Better Auth as the "password". Better Auth stores its scrypt hash, so the server can authenticate the user without ever seeing anything from which to derive the Master Key.
- **Data Key**: 32 random bytes that encrypt every record (XChaCha20-Poly1305, libsodium). The server keeps it twice, wrapped (encrypted): once under a key derived from the Master Key, once under the Recovery Key.
- **Recovery Key**: 32 random bytes shown once at sign-up as 13 groups of Crockford base32. It unwraps the Data Key when the password is forgotten; it also derives a **Recovery Proof**, whose SHA-256 the server keeps so it can check the user holds the key before handing out the wrapped Data Key.

Changing the password or recovering writes the new Auth Hash and the re-wrapped Data Key in one transaction and ends every session. Better Auth's own password, email and reset endpoints are disabled, since they would change the password without re-wrapping the key. Lose both the password and the Recovery Key and the data is gone for good: that is the price of nobody else being able to read it.

On the phone the Data Key is kept in SecureStore behind the fingerprint or device PIN, so the app unlocks without the password; signing out deletes it.

## Storage

One table, `EncryptedRecord(userId, id, kind, schemaVersion, ciphertext, updatedAt)`, like Standard Notes' items and Bitwarden's ciphers: separate tables only pay off where the server acts on a type differently, and this server acts on none. The record's id, kind and schema version are authenticated with the ciphertext, so the server cannot pass one record off as another. The app picks ids (UUIDs), writes in all-or-nothing batches (a split Budget Item, ADR 0003, is one batch), and bumps a kind's `schemaVersion` when its fields change, upgrading old records itself: the server cannot migrate what it cannot read.

## Consequences

- Every total (Monthly Budget, 50/30/20 shares, currency conversion, later Available Wealth and Paid Status) is computed on the phone by pure functions in `packages/shared`. The API has no domain logic left beyond accounts and exchange rates.
- The app downloads and decrypts all of a user's records after unlocking. Fine for a few thousand records; paging or a local cache would be needed far beyond that.
- Public data stays in the clear: the Categories ship in `packages/shared`, and exchange rates are fetched a whole day at a time, so the server learns which dates a user needs but not which currencies.
- The server still sees each user's email, how many records of each kind they have, their sizes and when they change.
- Sign-up needs an Invite (stored hashed), so strangers cannot create accounts and no email sending is needed.
