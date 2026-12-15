import assert from "node:assert/strict";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const directory = mkdtempSync(join(tmpdir(), "split-deadline-routes-"));
Object.assign(process.env, {
  DATABASE_DRIVER: "sqlite", DATABASE_PATH: join(directory, "smoke.db"), APP_SECRET: "test-only-route-secret",
  AI_PROVIDER: "gemini", GEMINI_API_KEY: "test-only-gemini-key", OPENAI_API_KEY: "", GEMINI_MODEL: "gemini-3.5-flash-lite",
});
await import("./mock-ai.cjs");
const { getDb } = await import("@/lib/db");
let projectId;
let checks = 0;

async function api(path, { method = "GET", body, status = 200 } = {}) {
  const routes = [
    [/^\/api\/admin\/users$/, () => "admin/users"],
    [/^\/api\/admin\/users\/([^/]+)$/, () => "admin/users/[id]"],
    [/^\/api\/auth\/(register|login|logout|me)$/, (match) => `auth/${match[1]}`],
    [/^\/api\/settings\/test$/, () => "settings/test"],
    [/^\/api\/settings$/, () => "settings"],
    [/^\/api\/projects$/, () => "projects"],
    [/^\/api\/projects\/([^/]+)\/(documents|generate-plan)$/, (match) => `projects/[id]/${match[2]}`],
    [/^\/api\/projects\/([^/]+)$/, () => "projects/[id]"],
    [/^\/api\/documents\/([^/]+)$/, () => "documents/[id]"],
    [/^\/api\/study-days\/([^/]+)\/lesson$/, () => "study-days/[id]/lesson"],
    [/^\/api\/study-days\/([^/]+)$/, () => "study-days/[id]"],
    [/^\/api\/quizzes\/generate$/, () => "quizzes/generate"],
    [/^\/api\/quizzes\/([^/]+)\/submit$/, () => "quizzes/[id]/submit"],
    [/^\/api\/quizzes\/([^/]+)$/, () => "quizzes/[id]"],
    [/^\/api\/analytics$/, () => "analytics"],
  ];
  const pathname = new URL(path, "http://localhost").pathname;
  const route = routes.find(([pattern]) => pattern.test(pathname));
  assert.ok(route, `Unrecognized test route: ${path}`);
  const match = pathname.match(route[0]);
  const handler = (await import(`@/app/api/${route[1](match)}/route`))[method];
  const request = new Request(`http://localhost${path}`, {
    method,
    headers: body && !(body instanceof FormData) ? { "Content-Type": "application/json" } : {},
    body: body instanceof FormData ? body : body === undefined ? undefined : JSON.stringify(body),
  });
  const response = await handler(request, { params: Promise.resolve({ id: match[1] }) });
  const json = await response.json();
  assert.equal(response.status, status, `${method} ${path}: ${JSON.stringify(json)}`);
  assert.ok(!JSON.stringify(json).includes("test-only-gemini-key"), "Responses must not expose keys");
  checks++;
  return json;
}

try {
  await api("/api/settings/test", { method: "POST", status: 401 });
  const initialUser = (await api("/api/auth/register", { method: "POST", body: { name: "Test User", email: "smoke@example.invalid", password: "test-password-123", role: "admin" } })).user;
  assert.equal(initialUser.role, "user");
  await api("/api/admin/users", { status: 403 });
  const settings = (await api("/api/settings")).settings;
  assert.equal(settings.ai_provider, "gemini");
  assert.equal(settings.has_env_api_key, true);
  await api("/api/settings/test", { method: "POST" });
  await api("/api/settings", { method: "PUT", body: { ai_provider: "gemini", custom_base_url: "not-a-url" }, status: 400 });
  await api("/api/settings", { method: "PUT", body: { ai_provider: "gemini", api_key: "personal-test-key" } });
  await api("/api/settings", { method: "PUT", body: { ai_provider: "openai-compatible" } });
  const switched = (await api("/api/settings")).settings;
  assert.equal(switched.has_custom_api_key, false);
  assert.equal(switched.has_env_api_key, false);
  await api("/api/settings", { method: "PUT", body: { ai_provider: "gemini" } });

  const project = { title: "Smoke test", subject: "Kiến thức", start_date: "2026-12-16", deadline: "2026-12-18", hours_per_day: 1, knowledge_level: "Beginner" };
  await api("/api/projects", { method: "POST", body: { ...project, start_date: "2026-02-30" }, status: 400 });
  projectId = (await api("/api/projects", { method: "POST", body: project })).project.id;
  await api(`/api/projects/${projectId}`, { method: "PATCH", body: { hours_per_day: -1 }, status: 400 });
  await api(`/api/projects/${projectId}`, { method: "PATCH", body: { description: "Đã cập nhật" } });
  assert.equal((await api(`/api/projects/${projectId}`)).project.description, "Đã cập nhật");
  const form = new FormData();
  form.append("files", new Blob(["# Kiến thức cơ bản\nĐây là nội dung tài liệu học tập dùng để kiểm thử ứng dụng."], { type: "text/plain" }), "smoke.txt");
  const document = (await api(`/api/projects/${projectId}/documents`, { method: "POST", body: form })).documents[0];
  assert.equal(document.status, "parsed");
  const plan = await api(`/api/projects/${projectId}/generate-plan`, { method: "POST", body: {} });
  const details = await api(`/api/projects/${projectId}`);
  assert.equal(details.studyDays[0].study_date, "2026-12-16");
  await api(`/api/study-days/${details.studyDays[0].id}`, { method: "PATCH", body: { study_date: "2026-02-30" }, status: 400 });
  await api(`/api/study-days/${details.studyDays[0].id}`, { method: "PATCH", body: { status: "completed" } });
  const originalError = console.error;
  console.error = () => {};
  try {
    await api(`/api/projects/${projectId}/generate-plan`, { method: "POST", body: { mode: "regenerate", customInstruction: "[TEST_INVALID_PLAN]" }, status: 502 });
  } finally { console.error = originalError; }
  const preserved = await api(`/api/projects/${projectId}`);
  assert.equal(preserved.activePlan.id, plan.planId);
  assert.equal(preserved.project.status, "active");
  assert.equal(preserved.studyDays[0].status, "completed");
  const lesson = (await api(`/api/study-days/${details.studyDays[0].id}/lesson`)).lesson;
  const quiz = await api("/api/quizzes/generate", { method: "POST", body: { lessonId: lesson.id } });
  const quizData = await api(`/api/quizzes/${quiz.quizId}`);
  assert.equal(quizData.questions.length, 5);
  assert.ok(quizData.questions.every((question) => !("correct_answer" in question)));
  const answers = Object.fromEntries(quizData.questions.map((question) => [question.id, "A"]));
  assert.equal((await api(`/api/quizzes/${quiz.quizId}/submit`, { method: "POST", body: { answers } })).score, 100);
  await api("/api/analytics");
  const secondUser = (await api("/api/auth/register", { method: "POST", body: { name: "Second User", email: "second@example.invalid", password: "test-password-456" } })).user;
  await api(`/api/projects/${projectId}`, { status: 404 });
  await api("/api/auth/login", { method: "POST", body: { email: "smoke@example.invalid", password: "test-password-123" } });
  await getDb().prepare("UPDATE users SET role = 'admin' WHERE id = ?").run(initialUser.id);
  const members = await api("/api/admin/users?search=second");
  assert.equal(members.users.length, 1);
  assert.ok(!("password_hash" in members.users[0]));
  await api(`/api/admin/users/${initialUser.id}`, { method: "PATCH", body: { banned: true }, status: 400 });
  await api(`/api/admin/users/${secondUser.id}`, { method: "PATCH", body: { banned: true, reason: "Test" } });
  await api("/api/auth/login", { method: "POST", body: { email: "second@example.invalid", password: "test-password-456" }, status: 403 });
  await api(`/api/admin/users/${secondUser.id}`, { method: "PATCH", body: { banned: false } });
  await api("/api/auth/login", { method: "POST", body: { email: "second@example.invalid", password: "test-password-456" } });
  await api(`/api/admin/users/${initialUser.id}`, { method: "PATCH", body: { banned: true }, status: 403 });
  await api("/api/auth/login", { method: "POST", body: { email: "smoke@example.invalid", password: "test-password-123" } });
  await api(`/api/documents/${document.id}`, { method: "DELETE" });
  assert.equal((await api(`/api/projects/${projectId}`)).project.analysis, null);
  await api("/api/auth/logout", { method: "POST" });
  await api("/api/projects", { status: 401 });
  assert.ok(!readFileSync(join(directory, "smoke.db")).includes(Buffer.from("personal-test-key")), "Personal API keys must be encrypted");
  console.log(`Passed ${checks} route integration checks (isolated database, mocked sessions and AI).`);
} finally {
  await getDb().close();
  rmSync(directory, { recursive: true, force: true });
  if (projectId) rmSync(join(process.cwd(), "storage", "uploads", projectId), { recursive: true, force: true });
}
