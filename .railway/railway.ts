import { defineRailway, github, postgres, project, service, volume } from "railway/iac";

// Variables are unmanaged: secrets are set with `railway variable set` from
// 1Password, never written here.
export default defineRailway(() => {
  const Postgres = postgres("Postgres", { region: "europe-west4-drams3a" });
  Postgres.networking = { privateNetworkEndpoint: "postgres" };
  const postgresVolume = volume("postgres-volume", { alerts: { usage: { "100": {}, "80": {}, "95": {} } }, allowOnlineResize: true, region: "europe-west4-drams3a", sizeMB: 50000 });
  const backend = service("backend", {
    source: github("iseft/peta", { branch: "main", checkSuites: false }),
    build: { buildEnvironment: "V3", builder: "RAILPACK", buildCommand: "pnpm run build:backend" },
    start: "pnpm run start:backend",
    preDeploy: "pnpm run prisma:deploy:backend",
    healthcheck: "/api/health",
    healthcheckTimeout: 300,
    replicas: { "europe-west4-drams3a": 1 },
  });

  return project("peta", {
    variables: { managed: false },
    resources: [backend, Postgres, postgresVolume],
  });
});
