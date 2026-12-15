import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";

process.env.NEXT_PUBLIC_API_BASE_URL = "https://api.example.invalid";
process.env.NEXT_PUBLIC_GITHUB_PAGES = "true";
const storage = new Map();
globalThis.window = { sessionStorage: {
  getItem: (key) => storage.get(key) ?? null,
  setItem: (key, value) => storage.set(key, value),
  removeItem: (key) => storage.delete(key),
} };
const { apiFetch } = await import("@/lib/api");
const { projectHref, lessonHref, quizHref } = await import("@/lib/routes");
const { allowedFrontendOrigin, wantsSessionToken } = await import("@/lib/cors");
const { middleware } = await import("@/middleware");
const { NextRequest } = await import("next/server");
const token = "a".repeat(64);
const storageKey = "study-planner-api-session";

beforeEach(() => { storage.clear(); process.env.FRONTEND_ORIGINS = "https://student.github.io"; });
after(() => { delete globalThis.window; });

test("Pages detail links use query IDs and encode arbitrary IDs safely", () => {
  assert.equal(projectHref("project-1"), "/plans/detail/?id=project-1");
  assert.equal(lessonHref("lesson-1"), "/lessons/detail/?id=lesson-1");
  assert.equal(quizHref("quiz&another=1"), "/quizzes/detail/?id=quiz%26another%3D1");
});
test("cross-origin login saves the user's session before the next API request", async (t) => {
  t.mock.method(globalThis, "fetch", async (url, init) => {
    assert.equal(url, "https://api.example.invalid/api/auth/login");
    assert.equal(init.headers.get("X-Client-Auth"), "token");
    assert.equal(init.credentials, "omit");
    return Response.json({ user: { name: "Student" }, sessionToken: token });
  });
  const response = await apiFetch("/api/auth/login", { method: "POST", body: "{}" });
  assert.equal(storage.get(storageKey), token);
  assert.equal((await response.json()).user.name, "Student");
});
test("authenticated Pages API calls use bearer auth without third-party cookies", async (t) => {
  storage.set(storageKey, token);
  t.mock.method(globalThis, "fetch", async (url, init) => {
    assert.equal(url, "https://api.example.invalid/api/projects");
    assert.equal(init.headers.get("Authorization"), `Bearer ${token}`);
    assert.equal(init.credentials, "omit");
    return Response.json({ projects: [] });
  });
  await apiFetch("/api/projects");
});
test("revoked sessions are removed from browser storage", async (t) => {
  storage.set(storageKey, token);
  t.mock.method(globalThis, "fetch", async () => Response.json({ error: "Chưa đăng nhập" }, { status: 401 }));
  await apiFetch("/api/projects");
  assert.equal(storage.has(storageKey), false);
});
test("logout clears the browser session", async (t) => {
  storage.set(storageKey, token);
  t.mock.method(globalThis, "fetch", async () => Response.json({ ok: true }));
  await apiFetch("/api/auth/logout", { method: "POST" });
  assert.equal(storage.has(storageKey), false);
});
test("a legacy backend cannot silently appear to log the Pages frontend in", async (t) => {
  t.mock.method(globalThis, "fetch", async () => Response.json({ user: { name: "Student" } }));
  await assert.rejects(apiFetch("/api/auth/login", { method: "POST" }), /chưa hỗ trợ/);
  assert.equal(storage.has(storageKey), false);
});
test("session-bearing API requests cannot be redirected to arbitrary URLs", async () => {
  await assert.rejects(apiFetch("https://untrusted.example.invalid/api/projects"), /không hợp lệ/);
});
test("the local application retains its cookie-based API behavior", async (t) => {
  process.env.NEXT_PUBLIC_API_BASE_URL = "";
  process.env.NEXT_PUBLIC_GITHUB_PAGES = "false";
  const { apiFetch: localFetch } = await import(new URL("../src/lib/api.ts?local", import.meta.url));
  t.mock.method(globalThis, "fetch", async (url, init) => {
    assert.equal(url, "/api/projects");
    assert.equal(init.credentials, "same-origin");
    assert.equal(init.headers.has("Authorization"), false);
    return Response.json({ projects: [] });
  });
  await localFetch("/api/projects");
  process.env.NEXT_PUBLIC_GITHUB_PAGES = "true";
});
test("only the configured frontend origin can request a session token", () => {
  assert.equal(allowedFrontendOrigin("https://student.github.io"), "https://student.github.io");
  assert.equal(allowedFrontendOrigin("https://student.github.io.evil.invalid"), null);
  assert.equal(allowedFrontendOrigin("null"), null);
  assert.equal(wantsSessionToken(new Request("https://api.example.invalid/api/auth/login", {
    headers: { Origin: "https://student.github.io", "X-Client-Auth": "token" },
  })), true);
  assert.equal(wantsSessionToken(new Request("https://api.example.invalid/api/auth/login", {
    headers: { Origin: "https://untrusted.invalid", "X-Client-Auth": "token" },
  })), false);
});
test("CORS handles preflight for Pages and rejects unknown origins", () => {
  const allowed = middleware(new NextRequest("https://api.example.invalid/api/auth/login", {
    method: "OPTIONS", headers: { Origin: "https://student.github.io", "Access-Control-Request-Headers": "authorization,content-type,x-client-auth" },
  }));
  assert.equal(allowed.status, 204);
  assert.equal(allowed.headers.get("Access-Control-Allow-Origin"), "https://student.github.io");
  assert.ok(allowed.headers.get("Access-Control-Allow-Headers").includes("Authorization"));
  const rejected = middleware(new NextRequest("https://api.example.invalid/api/projects", { headers: { Origin: "https://untrusted.invalid" } }));
  assert.equal(rejected.status, 403);
  assert.equal(rejected.headers.has("Access-Control-Allow-Origin"), false);
});
