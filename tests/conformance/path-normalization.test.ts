import { expect, it } from "vitest";
import { getHoneypotResponse } from "../../src/core.js";

const config = { domain: "test.example" };

it.each([
  "/wp-login.php%2fextra",
  "/wp-login.php%252fextra",
  "/wp-login.php%2e",
  "/WP-LOGIN.PHP",
  "/wp-login.php/extra",
  "/wp-login.php%00",
  "/wp-login.php\\extra",
])("does not normalize encoded or altered path %s into a honeypot endpoint", (path) => {
  expect(getHoneypotResponse(config, path)).toBeNull();
});

it("does not alias a double-slash path to the login endpoint", () => {
  const login = getHoneypotResponse(config, "/wp-login.php");
  const altered = getHoneypotResponse(config, "//wp-login.php");
  expect(altered?.body).not.toBe(login?.body);
});

it("does not treat prototype properties as endpoints", () => {
  for (const path of ["/constructor", "/toString", "/__proto__", "/hasOwnProperty"]) {
    expect(getHoneypotResponse(config, path)).toBeNull();
  }
});

it("keeps exact known endpoint matching", () => {
  expect(getHoneypotResponse(config, "/wp-login.php")?.status).toBe(200);
  expect(getHoneypotResponse(config, "/wp-login.php/")).toBeNull();
});
