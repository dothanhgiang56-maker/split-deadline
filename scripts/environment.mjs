import { existsSync } from "node:fs";

// Production environment values take priority over any local file.
export function loadEnvironment() {
  const supplied = new Set(Object.keys(process.env));
  if (existsSync(".env.local")) process.loadEnvFile(".env.local");
  if (existsSync(".env")) {
    const current = { ...process.env };
    process.loadEnvFile(".env");
    for (const [key, value] of Object.entries(current)) process.env[key] = value;
  }
  return supplied;
}

export function safeFailure(error) {
  const message = error instanceof Error ? error.message : "Lỗi không xác định";
  let safe = message.replace(/postgres(?:ql)?:\/\/[^\s)]+/gi, "[DATABASE_URL]");
  for (const name of ["DATABASE_URL", "DIRECT_URL", "GEMINI_API_KEY", "OPENAI_API_KEY", "APP_SECRET"]) {
    const value = process.env[name];
    if (value) {
      safe = safe.split(value).join("[REDACTED]");
      if (name.endsWith("URL")) {
        try { const password = new URL(value).password; if (password) safe = safe.split(password).join("[REDACTED]"); } catch {}
      }
    }
  }
  console.error(safe);
  process.exitCode = 1;
}
