import "./fastify-augmentation.js";
import { buildApp } from "./app.js";
import { createDb, createPool } from "./db/client.js";
import { startIntuitionPublisher } from "./intuition/index.js";
import { startMemberAccountsInfra } from "./intuition/member-accounts/index.js";
import { startRepositoryChecks } from "./services/project-repo-check.js";
import { startAiSummaryWorker } from "./services/ai-summary-worker.js";
import { verifyMessageMediaStorageAccess } from "./lib/media-storage/index.js";
import { runMigrationsIfConfigured } from "./migrate.js";
import { readPushConfig } from "./services/push.js";

// Fail the deploy on a wrong S3/R2 endpoint, bucket or key, instead of
// starting and failing every chat upload later.
try {
  const mediaStorage = await verifyMessageMediaStorageAccess();
  if (mediaStorage) console.log(mediaStorage);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}

await runMigrationsIfConfigured();
// #241 lot 3: say whether chat web push is on (VAPID keys set).
console.log(
  readPushConfig()
    ? "push: on (web push for the chat)"
    : "push: off (set VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY and VAPID_SUBJECT to enable)",
);
// The avatar URLs are stored with this prefix: without it, uploads answer 503.
if (process.env.NODE_ENV === "production") {
  console.log(
    process.env.AVATAR_PUBLIC_BASE_URL?.trim()
      ? "avatars: upload on"
      : "avatars: upload off (set AVATAR_PUBLIC_BASE_URL, e.g. https://api.example.com/uploads/avatars)",
  );
}
const pool = createPool();
const db = pool !== null ? createDb(pool) : null;
const intuitionPublisher = db ? startIntuitionPublisher(db) : null;
const aiSummaryWorker = db ? startAiSummaryWorker(db) : null;
const repositoryChecks = db ? startRepositoryChecks(db) : null;
console.log(
  repositoryChecks
    ? "github: repository checks on"
    : "github: repository checks off (set GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET, OAUTH_GITHUB_CALLBACK_URL and WEB_APP_URL to enable)",
);
const memberAccounts = startMemberAccountsInfra();

const app = await buildApp({ pool: pool ?? null });
const port = Number(process.env.PORT) || 4000;
const host = process.env.HOST ?? "0.0.0.0";

const shutdown = async () => {
  intuitionPublisher?.stop();
  aiSummaryWorker?.stop();
  repositoryChecks?.stop();
  memberAccounts?.stop();
  await app.close();
  if (pool) await pool.end();
};

process.on("SIGINT", () => {
  void shutdown().then(() => process.exit(0));
});
process.on("SIGTERM", () => {
  void shutdown().then(() => process.exit(0));
});

await app.listen({ port, host });
console.log(`api listening on http://${host}:${port}`);
