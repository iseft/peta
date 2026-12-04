# CLAUDE.md

**Teresa** (Track Expenses, Revenues, Earnings, Savings App): an Android budgeting app that puts a user's plan next to what they actually spend, against the 50/30/20 rule, plus a NestJS backend. It is for the operator and a few invited friends, distributed through Google Play internal testing (no marketing site, no domain), and end-to-end encrypted: the server cannot read anyone's data (ADR 0004). Domain vocabulary is in `GLOSSARY.md`; decisions in `docs/adr/`; scope and slices in `docs/mvp-spec.md`. Use the glossary's terms in code, comments and UI copy. The structure mirrors `~/repos/language-learning-app-blocker`, except that Teresa is online-first (ADR 0001).

## Commands

pnpm workspace monorepo (`apps/*`, `packages/*`). The API's package name is `backend` (dir `apps/api`). Node is pinned in `.nvmrc`: run `nvm use` first, tests refuse other majors.

```bash
pnpm run db:up               # Local Postgres on port 5435
pnpm run dev:backend         # NestJS watch mode (secrets from 1Password, see below)
pnpm run build:shared        # Rebuild packages/shared (required after any change to it)
pnpm run invite:create:dev   # Print a local Invite code (production: docs/mvp-spec.md, "Setup steps")
pnpm run dev:mobile          # Metro for apps/mobile; the installed development build connects to it
pnpm run android             # Build + install the Android development build, then start Metro (needs JAVA_HOME, see below)
pnpm run build:android:release  # Google Play upload bundle (.aab) in apps/mobile/build/, signed with the upload key from 1Password. Bump expo.version and expo.android.versionCode in app.json first
pnpm run play release        # Upload that .aab to Internal testing, notes from docs/store-listing/release-notes/<versionCode>.txt; also play status. Google Play Developer API with the service account key in teresa-release-mobile (Google Cloud project `teresa-play`). Testers install from Google Play only, never by USB
pnpm run test                # shared → backend → mobile
pnpm run lint
pnpm run type-check
cd apps/api && npx jest src/path/to/file.spec.ts       # Single test file
pnpm run prisma:migrate:backend                        # Create + apply a migration
cd apps/mobile && npx expo start                       # Also regenerates typed routes (.expo/types): run once after adding a screen, or type-check rejects its href
```

No `.env` files for the API or release builds. Every command that needs configuration runs through `node scripts/op-run.mjs <api|mobile> -- <command>` with `OP_VAULT` naming `deployment/env/<vault>.env`: plain values as written, secrets as `op://<vault>/<NAME>/credential`, read from that vault in the 1Password **business** account (istvanfabian.1password.eu). Vaults: `teresa-development-api` (local, dev secret only), `teresa-production-api` (Railway), `teresa-release-mobile` (upload key, Play service account). Locally op-run asks the 1Password app (Touch ID; needs Settings → Developer → "Integrate with other apps"); on Railway the backend has a read-only service account for its vault and holds only `OP_VAULT`, `OP_SERVICE_ACCOUNT_TOKEN` and `DATABASE_URL` (`deployment/railway/README.md`). Add a variable to the env file (and to `app-config.schema.ts`, which strips undeclared keys); a new secret also needs its item: `node scripts/op-provision-vault.mjs <vault>`. The only `.env` is an optional `apps/mobile/.env` with `EXPO_PUBLIC_API_URL=http://10.0.2.2:3000/api`, to point a development build at the local API.

## Architecture

- **End-to-end encryption (ADR 0004)** shapes everything: the app derives keys from the password (Argon2id), encrypts each user-entered thing into an Encrypted Record (XChaCha20-Poly1305, libsodium), and computes every total itself. The server stores ciphertext, wrapped keys and hashes. Never add a server feature that needs to read a user's amounts, names or dates; never send the password, Master Key or Data Key.
- `apps/api/`: NestJS 11, Prisma + PostgreSQL, Better Auth, zod. Deploys on Railway as service `backend`. Features:
  - `auth/`: Better Auth mounted at `/api/auth` (`better-auth.ts` is the only file that loads it, an ES module that Jest cannot), sign-up and password endpoints disabled; a global `AuthGuard` checks the session cookie, `@Public()` opts out, `@UserId()` reads the caller.
  - `account/`: invite-only registration, vault (wrapped Data Key), password change and recovery, account deletion. A password change writes the new Auth Hash and the re-wrapped Data Key in one transaction.
  - `records/`: Encrypted Records, read all at once and written in all-or-nothing batches.
  - `exchange-rates/`: caches the ECB's daily rates (Frankfurter API) and serves a whole day at a time.
  - `legal/`: the privacy policy and account-deletion pages Google Play links to (`/api/legal/privacy`, `/api/legal/delete-account`). Keep them true to ADR 0004.
- `packages/shared/` (`@teresa/shared`): `APP_NAME` (the display name, also in `apps/mobile/app.json`), zod schemas for API bodies and for each record kind (`records/records.ts`, with `RECORD_SCHEMA_VERSIONS`: bump one when its fields change and upgrade old records in the app), the fixed Categories, and the pure calculations the app runs (`budget/monthly-budget.ts`, `budget/budget-item-edit.ts`, `money/convert.ts`). Money is integer minor units with ISO 4217 exponents from `currencyExponent`, never from `Intl`; dates are `"YYYY-MM-DD"` strings. Every Budget Item stores its own rate to the Default Currency (ADR 0002).
- `apps/mobile/` (package `mobile`): Expo SDK 58 with Expo Router (`src/app/`), no local database (ADR 0001). `auth/session.tsx` owns sign-in, registration, the Recovery Key (re-asked until confirmed saved), unlocking (fingerprint/PIN via SecureStore, or the password) and sign-out; `crypto/vault-crypto.ts` holds the key hierarchy (tests run it on libsodium's WebAssembly build); `vault/vault-data.ts` decrypts; `api/queries.ts` exposes TanStack Query hooks that read the decrypted records and write encrypted batches. Decrypted data stays in memory. `EXPO_PUBLIC_API_URL` defaults to the production API (`src/config.ts`); `apps/mobile/.env` overrides it for local development, and release builds take it from `deployment/env/teresa-release-mobile.env`. Builds use Android Studio's bundled JDK: `export JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home" ANDROID_HOME="$HOME/Library/Android/sdk"`. Restart Metro after installing packages.
- `.railway/railway.ts`: Railway infrastructure as code (services, build/start/pre-deploy/health check). Build, pre-deploy and start run through `op-run`; variables are unmanaged and limited to `OP_VAULT`, `OP_SERVICE_ACCOUNT_TOKEN` and the `DATABASE_URL` reference. Change infra with `railway config plan`, then `railway config apply`; a service missing from the file gets deleted on apply.

### Backend conventions

- One folder per feature: `module → controller → service → repository`.
- Only repositories touch Prisma. Repositories expose CRUD only (`find*/create*/update*/delete*`); decisions such as get-or-create belong in services. Services may inject repositories directly, with no pass-through services.
- Validate request bodies with `ZodValidationPipe` and schemas from `packages/shared`.
- Throw domain errors from `common/exceptions` in services; global filters map them to HTTP.
- Name functions verb then noun (`findBudgetItems`). Comments only where they explain a why the code cannot. Split files past ~300 lines.
- Unit tests are `*.spec.ts` next to the code (Jest). Pure calculations live in `packages/shared` so they are tested without mocks.

## Workflow

- Conventional Commits (`feat:`, `fix(api):`, `docs:`). Husky runs lint + test on commit and type-check on push.
- Pause for user review before committing.
- Machine-wide agent tooling rules (e.g. the context-mode plugin's routing rules) live in the user's parent `CLAUDE.md`, not here. This line also stops that plugin from appending its block to this file.
