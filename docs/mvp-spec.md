# Teresa MVP spec

Teresa (Track Expenses, Revenues, Earnings, Savings App) compares a user's plan with what actually happens to their money, using Elizabeth Warren's 50/30/20 rule. Source requirements: `User_requirements_teresa_v2.pptx` (slides 1–6; slide 7 is long-term). Vocabulary is in `GLOSSARY.md`, decisions in `docs/adr/`.

## Stack (mirrors language-learning-app-blocker)

- pnpm workspace, Node 22, Husky, Conventional Commits.
- For the operator and a few invited friends: distributed through Google Play's internal testing track (up to 100 testers, not public), with no marketing site or domain. The API serves the privacy and account-deletion pages Play asks for. The display name, Teresa, is one constant (`packages/shared/src/app.ts`).
- End-to-end encrypted (ADR 0004): nobody but the user, the operator included, can read their data.
- `apps/api` (package `backend`): NestJS 11, Prisma + PostgreSQL, Better Auth (email + password, invite-only sign-up), zod; module → controller → service → repository. Stores Encrypted Records and serves ECB exchange rates.
- `apps/mobile` (package `mobile`): Expo + Expo Router, TanStack Query, libsodium. Decrypts records in memory and computes every view. Online-first (ADR 0001). Android first.
- `packages/shared` (`@teresa/shared`): zod schemas, record types, the Categories and the pure calculations (Monthly Budget, Budget Item edits, conversion).
- Railway project (service `backend`, Postgres) as code in `.railway/railway.ts`; secrets in 1Password vaults `teresa-*` (`deployment/railway/README.md`).
- English only.

## Domain rules

- 17 fixed Categories (in `packages/shared`) with fixed Budget Classes:
  - Need: Housing, Food, Transport, Household, Clothing, Health, Insurance, Debt Repayment.
  - Want: Services & Subscriptions (massage, hairdresser, streaming and the like), Hobbies, Social, Travel, Charity, Other.
  - Saving: Saving.
  - No class: Income, Bank Fees.
- Users create Subcategories. A Subcategory with history can only be archived.
- Budget Item: recurring (every N weeks/months/years, start date required when rarer than monthly, optional end date) or one-off. Changing an amount "from a date" splits the item (ADR 0003).
- Monthly Budget: recurring items as a monthly cost, an income/spending/remainder balance, and 50/30/20 shares against planned income.
- Annual Budget: the calendar of a year, Q1–Q4, past months greyed out, with Paid Status on one-off items.
- Transaction → Lines → optional Assignment (to a one-off Budget Item or the Emergency Fund). Amounts are positive; direction comes from the Category. Bank Fees can only be used on Transactions.
- Multiple currencies: original amount + currency + stored rate to the Default Currency (ADR 0002).
- Savings: one pot of Holdings (Asset Class, allocation %, expected return %). Lines in Saving Subcategories are Contributions. Estimated value is `V·(1+H/12)+B` per Holding per month. Rebalance calculator with a reminder date. Withdrawals are neutral for 50/30/20.
- Emergency Fund: Holdings with name and allocation only. Months Covered = balance ÷ monthly Need total, shown red below the Emergency Fund Target. Spending from it counts as spending in the chosen Subcategory.
- Settings: email (read-only), password change (re-wraps the Data Key, signs other devices out), name, Payment Details (copyable), Default Currency, Opening Balance, Emergency Fund Target, and derived values: Available Wealth, Annual Income, total savings, Active Categories.
- Accounts: sign-up with an Invite, email and password; a Recovery Key shown once replaces a forgotten password (asked again until confirmed saved; replaceable in Settings). Unlock with fingerprint or device PIN after the first sign-in.
- First launch: onboarding for Default Currency, Opening Balance and Emergency Fund Target.

## Out of scope for now

Wishlist and Envelopes, Savings Goals, receipt recognition, Excel import, household mode, AI categorisation, sole-trader tracker, tracked accounts, asset-price API, widgets, offline mode, iOS release.

## Slices

1. **Scaffold + Settings + Categories + Monthly Budget**:
   - monorepo, CI hooks, Railway + 1Password;
   - end-to-end encryption: Better Auth accounts, Invites, Recovery Key, Encrypted Records;
   - mobile onboarding, Settings, Subcategories and the Monthly Budget.
2. **Transactions**: list, entry, split, multi-currency, Available Wealth.
3. **Annual Budget**: calendar, Paid Status, Annual Income.
4. **Savings + Emergency Fund**: Holdings, Contributions, estimates, rebalance, Months Covered.
5. **Expense Analysis**: planned vs actual bar chart and pie charts by (Sub)Category over a period.

## Setup steps that need you

- Railway and 1Password are set up (`deployment/railway/README.md`).
- Google Play: create the app, internal testing track, testers list, privacy policy URL, Data safety.
- First Invites: `railway ssh --service backend -- node scripts/op-run.mjs api -- pnpm --filter backend invite:create`.
- Each release: bump `expo.android.versionCode`, add `docs/store-listing/release-notes/<versionCode>.txt`, `pnpm run build:android:release`, then `pnpm run play release`.
