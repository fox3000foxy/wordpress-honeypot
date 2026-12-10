import type { HoneypotResponse } from "./types.js";

/** Apply representation validators and return a bodyless 304 when appropriate. */
export function applyConditionalRequest(
  response: HoneypotResponse,
  requestHeaders: Record<string, string | string[] | undefined>,
  method = "GET",
): HoneypotResponse {
  const body = response.body;
  // Stable non-cryptographic validator: this is a cache validator, not a security hash.
  let hash = 2166136261;
  for (let i = 0; i < body.length; i++) hash = Math.imul(hash ^ body.charCodeAt(i), 16777619) >>> 0;
  const etag = `W/"${hash.toString(16)}-${body.length.toString(16)}"`;
  const headers: Record<string, string> = {
    ...response.headers,
    ETag: etag,
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "X-Frame-Options": "SAMEORIGIN",
  };
  // Bodies can contain generated timestamps and request-specific data. Do not
  // advertise a Last-Modified date that would imply a stable file modification time.
  delete headers["Last-Modified"];
  const raw = requestHeaders["if-none-match"];
  const candidates = (Array.isArray(raw) ? raw.join(",") : raw ?? "").split(",").map((value) => value.trim());
  const matches = candidates.includes("*") || candidates.some((candidate) => candidate === etag || candidate.replace(/^W\//, "") === etag.replace(/^W\//, ""));
  if (response.status === 200 && matches) {
    delete headers["Content-Length"];
    return { status: method === "GET" || method === "HEAD" ? 304 : 412, headers, body: "" };
  }
  return { ...response, headers };
}
