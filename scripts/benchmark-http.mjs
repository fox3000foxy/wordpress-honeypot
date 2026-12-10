import { createServer, request, Agent } from "node:http";
import { performance } from "node:perf_hooks";
import { nodeHttpHandler } from "../dist/esm/adapters/node-http.js";

const handler = nodeHttpHandler({ domain: "benchmark.example" });
const server = createServer((req, res) => {
  if (!handler(req, res)) { res.statusCode = 404; res.end(); }
});
const agent = new Agent({ keepAlive: true, maxSockets: 16 });
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const port = server.address().port;
const paths = ["/wp-login.php", "/robots.txt", "/sitemap-0.xml", "/unrelated"];
const call = (i) => new Promise((resolve, reject) => {
  const req = request({ host: "127.0.0.1", port, path: paths[i % paths.length], agent }, (res) => {
    res.resume();
    res.on("end", resolve);
    res.on("error", reject);
  });
  req.on("error", reject);
  req.end();
});
try {
  await Promise.all(Array.from({ length: 100 }, (_, i) => call(i)));
  const count = 10000;
  const before = process.memoryUsage().rss;
  const cpu = process.cpuUsage();
  const start = performance.now();
  await Promise.all(Array.from({ length: 16 }, async (_, worker) => {
    for (let i = worker; i < count; i += 16) await call(i);
  }));
  const elapsed = performance.now() - start;
  const usage = process.cpuUsage(cpu);
  console.log(JSON.stringify({ requests: count, concurrency: 16, elapsedMs: elapsed, requestsPerSecond: Math.round(count * 1000 / elapsed), cpuMs: (usage.user + usage.system) / 1000, rssBeforeMiB: before / 1048576, rssAfterMiB: process.memoryUsage().rss / 1048576 }, null, 2));
} finally {
  agent.destroy();
  await new Promise((resolve) => server.close(resolve));
}
