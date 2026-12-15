import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const directory = mkdtempSync(join(tmpdir(), "split-deadline-test-"));
process.env.DATABASE_DRIVER = "sqlite";
process.env.DATABASE_PATH = join(directory, "test.db");
process.env.APP_SECRET = "test-only-encryption-secret";

const { getDb, withTransaction } = await import("@/lib/db");
const { encryptSecret } = await import("@/lib/crypto");
const { computeAvailableStudyDates, isISODate } = await import("@/lib/utils");
const { projectSchema } = await import("@/lib/project-validation");
const { parseDocumentBuffer } = await import("@/lib/document-parser");
const { resolveUserAIConfig, generateText, generateJSON, AIConfigError, AIRequestError } = await import("@/lib/ai/client");
const { generateStudyPlanFromAnalysis, generateQuizContent, gradeOpenEndedAnswers } = await import("@/lib/ai/study-engine");
const db = getDb();

beforeEach(async () => {
  await db.exec("DELETE FROM users");
  await db.prepare("INSERT INTO users (id, email, name, password_hash) VALUES (?, ?, ?, ?)")
    .run("test-user", "test@example.invalid", "Test", "unused");
  process.env.AI_PROVIDER = "gemini";
  process.env.GEMINI_API_KEY = "gemini-test-key";
  process.env.GEMINI_MODEL = "gemini-3.5-flash-lite";
  process.env.OPENAI_API_KEY = "openai-test-key";
  process.env.OPENAI_MODEL = "test-openai-model";
});

after(async () => { await db.close(); rmSync(directory, { recursive: true, force: true }); });

async function settings(provider, encryptedKey = null, model = "") {
  await db.prepare("INSERT INTO user_settings (id, user_id, ai_provider, ai_model, encrypted_api_key) VALUES (?, ?, ?, ?, ?)")
    .run("settings", "test-user", provider, model, encryptedKey);
}

function mockGemini(t, value) {
  t.mock.method(globalThis, "fetch", async () => Response.json({
    candidates: [{ content: { parts: [{ text: typeof value === "string" ? value : JSON.stringify(value) }] } }],
  }));
}

test("explicit Gemini selection overrides an OpenAI server default", async () => {
  process.env.AI_PROVIDER = "openai-compatible";
  await settings("gemini");
  const config = await resolveUserAIConfig("test-user");
  assert.equal(config.provider, "gemini");
  assert.equal(config.apiKey, "gemini-test-key");
  assert.equal(config.model, "gemini-3.5-flash-lite");
});

test("OpenAI settings use the OpenAI model and key", async () => {
  await settings("openai-compatible");
  const config = await resolveUserAIConfig("test-user");
  assert.equal(config.model, "test-openai-model");
  assert.equal(config.apiKey, "openai-test-key");
});

test("encrypted personal keys take priority over environment keys", async () => {
  await settings("gemini", encryptSecret("personal-test-key"));
  assert.equal((await resolveUserAIConfig("test-user")).apiKey, "personal-test-key");
});

test("server API keys cannot be redirected to a different provider URL", async () => {
  await settings("openai-compatible");
  await db.prepare("UPDATE user_settings SET custom_base_url = ?").run("https://example.invalid/v1");
  await assert.rejects(async () => await resolveUserAIConfig("test-user"), AIConfigError);
  await db.prepare("UPDATE user_settings SET encrypted_api_key = ?").run(encryptSecret("personal-test-key"));
  assert.equal((await resolveUserAIConfig("test-user")).baseUrl, "https://example.invalid/v1");
});

test("broken encryption reports a configuration error", async () => {
  await settings("gemini", "invalid-ciphertext");
  await assert.rejects(async () => await resolveUserAIConfig("test-user"), AIConfigError);
});

test("a missing Gemini key does not fall back to an OpenAI key", async () => {
  process.env.GEMINI_API_KEY = "  ";
  await assert.rejects(async () => await resolveUserAIConfig("test-user"), AIConfigError);
});

test("Gemini sends the key only in a header and excludes thought parts", async (t) => {
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(new URL(url).search, "");
    assert.equal(options.headers["x-goog-api-key"], "gemini-test-key");
    assert.ok(options.signal instanceof AbortSignal);
    assert.ok(!("temperature" in JSON.parse(options.body).generationConfig));
    return Response.json({ candidates: [{ content: { parts: [
      { thought: true, text: "private thought" }, { text: "OK" },
    ] } }] });
  });
  assert.equal(await generateText("test-user", "Test", "Hello"), "OK");
});

test("API errors redact keys and do not retry invalid credentials", async (t) => {
  let calls = 0;
  t.mock.method(globalThis, "fetch", async () => {
    calls++;
    return Response.json({ error: { message: "Invalid key gemini-test-key" } }, { status: 400 });
  });
  await assert.rejects(generateText("test-user", "Test", "Hello"), (error) => {
    assert.ok(error instanceof AIRequestError);
    assert.equal(error.status, 400);
    assert.ok(!error.message.includes("gemini-test-key"));
    return true;
  });
  assert.equal(calls, 1);
});

test("fenced JSON responses are parsed", async (t) => {
  mockGemini(t, '```json\n{"ok":true}\n```');
  assert.deepEqual(await generateJSON("test-user", "Test", "JSON"), { ok: true });
});

test("empty plans are rejected before replacing existing data", async (t) => {
  mockGemini(t, { feasibility_status: "feasible", feasibility_note: "", summary: "", total_estimated_hours: 1, days: [] });
  await assert.rejects(generateStudyPlanFromAnalysis("test-user", { total_estimated_hours: 1 },
    { subject: "Test", knowledge_level: "Beginner", hours_per_day: 1, deadline: "2026-12-17" },
    ["2026-12-16"]), AIRequestError);
});

test("AI plan dates are normalized to available days", async (t) => {
  mockGemini(t, { feasibility_status: "feasible", feasibility_note: "", summary: "", total_estimated_hours: 1, days: [{
    day_number: 99, study_date: "2000-01-01", title: "Test", day_type: "learning", topics: ["A"], objectives: [],
    estimated_hours: 1, difficulty: "basic", priority: "high", source_chunk_ids: [],
  }] });
  const plan = await generateStudyPlanFromAnalysis("test-user", { total_estimated_hours: 1 },
    { subject: "Test", knowledge_level: "Beginner", hours_per_day: 1, deadline: "2026-12-17" }, ["2026-12-16"]);
  assert.equal(plan.days[0].study_date, "2026-12-16");
  assert.equal(plan.days[0].day_number, 1);
});

test("invalid quizzes and string grading booleans are rejected", async (t) => {
  mockGemini(t, { title: "Empty", questions: [] });
  await assert.rejects(generateQuizContent("test-user", "Test", "source", "lesson", 5), AIRequestError);
  globalThis.fetch = async () => Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify({
    results: { question: { is_correct: "false", feedback: "wrong" } },
  }) }] } }] });
  await assert.rejects(gradeOpenEndedAnswers("test-user", [{ question_id: "question" }]), AIRequestError);
});

test("long paragraphs retain their tail and every chunk stays within the limit", async () => {
  const source = "kiến thức ".repeat(5000) + "NỘI DUNG CUỐI CÙNG";
  const parsed = await parseDocumentBuffer(Buffer.from(source), "long.txt", "text/plain");
  assert.ok(parsed.chunks.length > 1);
  assert.ok(parsed.chunks.every((chunk) => chunk.content.length <= 10000));
  assert.ok(parsed.chunks.at(-1).content.includes("NỘI DUNG CUỐI CÙNG"));
});

test("heading-only sections are preserved", async () => {
  const parsed = await parseDocumentBuffer(Buffer.from("# Chương một kiến thức\n# Chương hai nâng cao"), "headings.txt", "text/plain");
  assert.equal(parsed.sections.length, 2);
  assert.ok(parsed.chunks[0].content.includes("Chương một kiến thức"));
});

test("calendar validation handles leap years and rest days", () => {
  assert.equal(isISODate("2026-02-30"), false);
  assert.equal(isISODate("2028-02-29"), true);
  assert.deepEqual(computeAvailableStudyDates("2026-02-30", "2026-03-03"), []);
  assert.deepEqual(computeAvailableStudyDates("2026-12-14", "2026-12-17", ["weekday:2", "2026-12-16"]), ["2026-12-14", "2026-12-17"]);
});

test("project validation rejects invalid dates, hours, and rest days", () => {
  const project = { title: "Test", subject: "Test", start_date: "2026-12-16", deadline: "2026-12-17", hours_per_day: 1, knowledge_level: "Beginner" };
  assert.equal(projectSchema.safeParse(project).success, true);
  for (const change of [{ start_date: "2026-02-30" }, { hours_per_day: -1 }, { off_days: ["weekday:9"] }, { deadline: "2026-12-01" }]) {
    assert.equal(projectSchema.safeParse({ ...project, ...change }).success, false);
  }
});

test("failed multi-step writes roll back without deleting previous records", async () => {
  await assert.rejects(async () => await withTransaction(async () => {
    await db.prepare("UPDATE users SET name = 'Changed' WHERE id = 'test-user'").run();
    await db.prepare("INSERT INTO sessions (token, user_id, expires_at) VALUES ('test', 'missing-user', '2030-01-01')").run();
  }));
  assert.equal((await db.prepare("SELECT name FROM users WHERE id = 'test-user'").get()).name, "Test");
});
