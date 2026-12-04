# Railway and configuration

Railway project "teresa" is defined in `.railway/railway.ts` (review
`railway config plan` before every `railway config apply`).

## Configuration and secrets

As in the operator's other projects since the October 2026 Railway breach, no
application configuration is kept in Railway and there are no `.env` files
for the API. The backend service holds only:

- `OP_VAULT`: `teresa-production-api`
- `OP_SERVICE_ACCOUNT_TOKEN`: a service account that can only read that vault
- what Railway generates: `DATABASE_URL` (a reference to Postgres)

Everything else is in `deployment/env/<vault>.env`, reviewed like code: plain
values as written, secrets as `KEY=op://<vault>/KEY/credential`, one API
Credential item per secret, titled by its name, in the 1Password business
account (istvanfabian.1password.eu). Build, pre-deploy and start all run
through `node scripts/op-run.mjs api -- pnpm run …`, which refuses to start
while any secret is missing or empty and names every one, and warns about a
variable still set in Railway (the file wins). `NODE_ENV` comes from the
builder and stays out of the files.

Local development and the Android release build use the same files
(`teresa-development-api`, `teresa-release-mobile`) through the 1Password desktop
app instead of a token: no service account, and Touch ID approves each run.
It needs Settings → Developer → "Integrate with other apps" in the 1Password
app. The development vault holds development secrets only.

Setting up the production vault:

```bash
node scripts/op-provision-vault.mjs teresa-production-api   # vault + empty items; lists what is still empty
# put each value into its item, re-run until nothing is empty
op service-account create "railway-teresa-production-api" \
  --vault teresa-production-api:read_items --raw --account istvanfabian.1password.eu |
  railway variables --service backend --environment production \
    --set-from-stdin OP_SERVICE_ACCOUNT_TOKEN --skip-deploys
railway variables --service backend --environment production --set OP_VAULT=teresa-production-api --skip-deploys
```

Then delete every other variable from Railway (keep `DATABASE_URL`) and
redeploy: deleting variables does not redeploy by itself.

Changing a plain value is a commit and a deploy. Rotating a secret is editing
its item and redeploying. Rotating the token is creating a new service
account, setting it as above, and revoking the old one in 1Password. The
Postgres password is the exception: Railway generates it for its database
service, so it stays there and reaches the API as a reference.

### What this does not protect against

The service account token is still a Railway variable, so a Railway-wide
breach hands an attacker read access to `teresa-production-api`. For Teresa that
vault holds only the session-signing secret: user data is end-to-end
encrypted (ADR 0004), so neither the vault nor the database lets anyone read
amounts, names or dates.
