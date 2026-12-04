import { defineRailway, github, postgres, project, service, volume } from "railway/iac";

// Variables are unmanaged and limited to OP_VAULT, OP_SERVICE_ACCOUNT_TOKEN
// and Railway's own references: every command runs through scripts/op-run.mjs,
// which loads deployment/env/<OP_VAULT>.env and its 1Password vault
// (deployment/railway/README.md). Chains live in root package.json scripts:
// Railpack drops nested quotes, so commands here stay plain argv.
export default defineRailway(() => {
  const Postgres = postgres("Postgres", { region: "europe-west4-drams3a" });
  Postgres.networking = { privateNetworkEndpoint: "postgres" };
  const postgresVolume = volume("postgres-volume", { alerts: { usage: { "100": {}, "80": {}, "95": {} } }, allowOnlineResize: true, region: "europe-west4-drams3a", sizeMB: 50000 });
  const backend = service("backend", {
    source: github("iseft/teresa", { branch: "main", checkSuites: false }),
    build: { buildEnvironment: "V3", builder: "RAILPACK", buildCommand: "node scripts/op-run.mjs api -- pnpm run railway:build:backend" },
    start: "node scripts/op-run.mjs api -- pnpm run start:backend",
    preDeploy: "node scripts/op-run.mjs api -- pnpm run railway:predeploy:backend",
    healthcheck: "/api/health",
    healthcheckTimeout: 300,
    replicas: { "europe-west4-drams3a": 1 },
  });

  return project("teresa", {
    variables: { managed: false },
    resources: [backend, Postgres, postgresVolume],
  });
});
