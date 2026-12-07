// Run against a local production build with demo data only.
import { cpus } from "node:os";
const base = "http://127.0.0.1:" + Number(process.argv[2] || 4391);
const paths = [
  "/filter?species=CAT",
  "/filter?species=DOG",
  "/promo",
  "/filter?page=2",
  "/",
];
async function read(path) {
  const r = await fetch(base + path, { redirect: "error" });
  if (!r.ok || !(await r.text()).includes("</html>")) throw Error(path);
}
for (const path of paths) await read(path);
console.log(cpus()[0].model, process.version);
for (const users of [10, 30, 50]) {
  const times = [];
  let errors = 0;
  await Promise.all(
    Array.from({ length: users }, async (_, i) => {
      for (let j = 0; j < 10; j++) {
        const start = performance.now();
        try {
          await read(paths[(i + j) % paths.length]);
          times.push(performance.now() - start);
        } catch {
          errors++;
        }
        await new Promise((resolve) =>
          setTimeout(resolve, Math.max(0, 5000 - (performance.now() - start))),
        );
      }
    }),
  );
  times.sort((a, b) => a - b);
  console.log({
    users,
    ok: times.length,
    errors,
    p95: Math.round(times[Math.ceil(times.length * 0.95) - 1]),
  });
}
