// Healthcheck for the Alto bundler container (ADR 0011 §5, spike #205).
// Unhealthy when Alto does not answer eth_chainId, or when the API reports an
// operation sent to this Alto instance (after it started) without receipt
// past the stuck delay. The orchestrator then restarts the container.
// An unreachable API never marks Alto unhealthy.
import { readFileSync } from "node:fs";

const port = process.env.ALTO_PORT || "4337";
const apiUrl = process.env.ALTO_HEALTH_API_URL?.trim().replace(/\/$/, "");

async function rpc(method) {
  const res = await fetch(`http://127.0.0.1:${port}/rpc`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params: [] }),
    signal: AbortSignal.timeout(5000),
  });
  const body = await res.json();
  if (body.error) throw new Error(body.error.message);
  return body.result;
}

try {
  await rpc("eth_chainId");
} catch (error) {
  console.error(`alto does not answer: ${error.message}`);
  process.exit(1);
}

if (apiUrl) {
  let health = null;
  try {
    const res = await fetch(`${apiUrl}/health`, { signal: AbortSignal.timeout(5000) });
    health = await res.json();
  } catch {
    process.exit(0);
  }
  const stuckAt = health?.memberAccounts?.stuckOpSubmittedAt;
  if (stuckAt) {
    const startedAt = Number(readFileSync("/tmp/alto-started-at", "utf8")) * 1000;
    if (Date.parse(stuckAt) > startedAt) {
      console.error(`operation sent at ${stuckAt} has no receipt: bundler stuck`);
      process.exit(1);
    }
  }
}
process.exit(0);
