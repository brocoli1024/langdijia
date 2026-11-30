// Usage: node scripts/benchmark-discovery.mjs http://127.0.0.1:3000
import { performance } from "node:perf_hooks";
const origin = new URL(process.argv[2] ?? "http://127.0.0.1:3000");
if (!["127.0.0.1", "localhost", "[::1]"].includes(origin.hostname))
  throw Error("Benchmark requires a local demo server");
let cookie = "";
const times = [];
for (let i = 0; i < 55; i++) {
  const start = performance.now();
  const response = await fetch(new URL("/api/discover?count=10", origin), {
    headers: { cookie },
  });
  const json = await response.json();
  if (!response.ok || json.pets?.length !== 10)
    throw Error("Expected ten recommended pets");
  const next = response.headers
    .getSetCookie()
    .find((v) => v.startsWith("paw_anon="));
  if (next) cookie = next.split(";")[0];
  if (i >= 5) times.push(performance.now() - start);
}
times.sort((a, b) => a - b);
console.log(
  JSON.stringify({
    warmup: 5,
    samples: times.length,
    concurrency: 1,
    p50Ms: +times[24].toFixed(1),
    p95Ms: +times[47].toFixed(1),
    maxMs: +times.at(-1).toFixed(1),
  }),
);
