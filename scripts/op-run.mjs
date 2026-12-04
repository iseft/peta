// Runs a command with its environment from deployment/env/<OP_VAULT>.env:
// plain values as written, op:// references read from 1Password. Each app in
// each environment has its own vault.
//
// On Railway each service has a read-only service account for its vault, so
// Railway holds only OP_VAULT, OP_SERVICE_ACCOUNT_TOKEN and the values it
// generates itself. On a Mac, with no token set, it asks the 1Password
// desktop app instead (Touch ID), signed in to the business account; no
// secret or token is written to disk.
//
//   node scripts/op-run.mjs <api|mobile> -- <command> [args...]
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient, DesktopAuth } from '@1password/sdk';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const APPS = new Set(['api', 'mobile']);
// The business account, as the 1Password app's sidebar names it (its UUID
// works too).
const DESKTOP_ACCOUNT = process.env.OP_ACCOUNT ?? 'I. Fabian Business';

const fail = (message) => {
  console.error(`op-run: ${message}`);
  process.exit(1);
};

export const parseEnvFile = (text, vault) => {
  const plain = {};
  const secrets = new Map();
  for (const [index, line] of text.split('\n').entries()) {
    if (!line.trim() || line.startsWith('#')) continue;
    const match = line.match(/^([A-Z_][A-Z0-9_]*)=(.*)$/);
    if (!match) throw new Error(`line ${index + 1} is not KEY=value`);
    const [, key, value] = match;
    if (key in plain || secrets.has(key)) throw new Error(`${key} is set twice`);
    if (!value.startsWith('op://')) {
      plain[key] = value;
    } else if (value.startsWith(`op://${vault}/`)) {
      secrets.set(key, value);
    } else {
      throw new Error(`${key} points outside the ${vault} vault`);
    }
  }
  return { plain, secrets };
};

const resolveAll = async (token, references) => {
  if (token) {
    const client = await createClient({
      auth: token,
      integrationName: 'teresa-railway',
      integrationVersion: '1',
    });
    return client.secrets.resolveAll(references);
  }
  try {
    const client = await createClient({
      auth: new DesktopAuth(DESKTOP_ACCOUNT),
      integrationName: 'teresa-local',
      integrationVersion: '1',
    });
    return await client.secrets.resolveAll(references);
  } catch (error) {
    fail(
      `could not read from the 1Password app (${error.message}). Open 1Password, sign in to ` +
        `"${DESKTOP_ACCOUNT}", and turn on Settings → Developer → "Integrate with other apps".`,
    );
  }
};

const resolveSecrets = async (token, secrets) => {
  if (secrets.size === 0) return { resolved: {}, problems: [] };
  const { individualResponses } = await resolveAll(token, [...secrets.values()]);

  const resolved = {};
  const problems = [];
  for (const [key, reference] of secrets) {
    const { content, error } = individualResponses[reference] ?? {};
    if (error) problems.push(`${key}: ${error.type}`);
    else if (!content?.secret) problems.push(`${key}: empty`);
    else resolved[key] = content.secret;
  }
  return { resolved, problems };
};

const run = (command, args, env) => {
  const child = spawn(command, args, { stdio: 'inherit', env });
  for (const signal of ['SIGTERM', 'SIGINT']) {
    process.on(signal, () => child.kill(signal));
  }
  child.on('error', (error) => fail(`could not start ${command}: ${error.message}`));
  child.on('exit', (code, signal) => process.exit(code ?? 128 + (signal === 'SIGINT' ? 2 : 15)));
};

const main = async () => {
  const [app, separator, command, ...args] = process.argv.slice(2);
  if (!APPS.has(app) || separator !== '--' || !command) {
    fail('usage: node scripts/op-run.mjs <api|mobile> -- <command> [args...]');
  }

  const { OP_SERVICE_ACCOUNT_TOKEN: token, OP_VAULT: vault, ...env } = process.env;
  // Railway has no 1Password app to fall back on.
  if (!token && env.RAILWAY_ENVIRONMENT_NAME) fail('OP_SERVICE_ACCOUNT_TOKEN is not set');
  if (!vault) fail('OP_VAULT is not set');
  if (!vault.endsWith(`-${app}`)) fail(`OP_VAULT ${vault} is not a vault for the ${app} app`);

  const path = join(ROOT, 'deployment', 'env', `${vault}.env`);
  let plain, secrets;
  try {
    ({ plain, secrets } = parseEnvFile(readFileSync(path, 'utf8'), vault));
  } catch (error) {
    fail(`${path}: ${error.message}`);
  }

  const { resolved, problems } = await resolveSecrets(token, secrets);
  if (problems.length > 0) {
    fail(`missing from 1Password vault ${vault}:\n  ${problems.join('\n  ')}`);
  }

  const fromFile = { ...plain, ...resolved };
  const shadowed = Object.keys(fromFile).filter((key) => key in env);
  if (shadowed.length > 0) {
    console.warn(`op-run: ${path} overrides Railway for ${shadowed.join(', ')}; delete them from Railway`);
  }

  console.log(
    `op-run: ${Object.keys(plain).length} values and ${secrets.size} secrets from ${vault} for ${app}` +
      (token ? '' : ' (1Password app)'),
  );
  run(command, args, { ...env, ...fromFile });
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error) => fail(error.message));
}
