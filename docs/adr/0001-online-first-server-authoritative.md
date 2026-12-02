# Online-first, no local database

The mobile app reads and writes through the API, with TanStack Query holding responses in memory; there is no local database and no offline mode. This deliberately departs from language-learning-app-blocker, whose offline-first SQLite sync exists only because its Gate must open instantly without a network.

The original decision also made the server authoritative for every derived total. ADR 0004 (end-to-end encryption) supersedes that part: the server can no longer read amounts, so the app computes every total from the records it decrypts.

## Consequences

- Recording a Transaction needs a connection; an offline queue can be added later without changing the API.
- Sign-in is required before any use; there are no anonymous on-device users.
- Decrypted data lives only in memory, never on the phone's storage.
