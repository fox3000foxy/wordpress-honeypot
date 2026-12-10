import { performance } from "node:perf_hooks";
import { getHoneypotResponse } from "../dist/esm/index.js";

const config = { domain: "benchmark.example" };
const paths = ["/wp-login.php", "/robots.txt", "/sitemap-0.xml", "/unrelated"];
const count = 100000;
for (let i = 0; i < 1000; i++) getHoneypotResponse(config, paths[i % paths.length]);
const before = process.memoryUsage();
const cpu = process.cpuUsage();
const start = performance.now();
for (let i = 0; i < count; i++) getHoneypotResponse(config, paths[i % paths.length]);
const elapsed = performance.now() - start;
const usage = process.cpuUsage(cpu);
const after = process.memoryUsage();
console.log(JSON.stringify({ node: process.version, requests: count, elapsedMs: elapsed, requestsPerSecond: Math.round(count * 1000 / elapsed), cpuMs: (usage.user + usage.system) / 1000, rssBeforeMiB: before.rss / 1048576, rssAfterMiB: after.rss / 1048576 }, null, 2));
