import { getDb } from "@/lib/db";
import { decryptSecret } from "@/lib/crypto";
import {
  getDefaultAIModel,
  getDefaultAIProvider,
  getEnvironmentAPIKey,
  type AIProviderType,
} from "@/lib/ai/config";

export type { AIProviderType } from "@/lib/ai/config";

export interface ResolvedAIConfig {
  provider: AIProviderType;
  model: string;
  apiKey: string;
  baseUrl?: string;
}

export class AIConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AIConfigError";
  }
}

export class AIRequestError extends Error {
  status?: number;
  constructor(message: string, status?: number) {
    super(message);
    this.name = "AIRequestError";
    this.status = status;
  }
}

// Simple per-process rate limiter (ensures gentle spacing for Free Tier quotas)
let lastRequestTimestamp = 0;
const MIN_REQUEST_INTERVAL_MS = 600;

async function throttleRequest() {
  const now = Date.now();
  const scheduledAt = Math.max(now, lastRequestTimestamp + MIN_REQUEST_INTERVAL_MS);
  lastRequestTimestamp = scheduledAt;
  if (scheduledAt > now) {
    await new Promise((resolve) =>
      setTimeout(resolve, scheduledAt - now)
    );
  }
}

export async function resolveUserAIConfig(userId: string): Promise<ResolvedAIConfig> {
  const db = getDb();
  const settings = await db
    .prepare(
      `SELECT ai_provider, ai_model, encrypted_api_key, custom_base_url
       FROM user_settings WHERE user_id = ?`
    )
    .get(userId) as
    | {
        ai_provider: string;
        ai_model: string;
        encrypted_api_key: string | null;
        custom_base_url: string | null;
      }
    | undefined;

  const provider: AIProviderType =
    settings?.ai_provider === "gemini" || settings?.ai_provider === "openai-compatible"
      ? settings.ai_provider
      : getDefaultAIProvider();

  let apiKey = "";
  if (settings?.encrypted_api_key) {
    const decrypted = decryptSecret(settings.encrypted_api_key);
    if (!decrypted) {
      throw new AIConfigError("Không thể giải mã API Key đã lưu. Vui lòng nhập lại khóa trong Cài đặt.");
    }
    apiKey = decrypted.trim();
  }

  if (!apiKey) {
    apiKey = getEnvironmentAPIKey(provider);
  }

  if (!apiKey) {
    throw new AIConfigError(
      provider === "gemini"
        ? "Chưa cấu hình Gemini API Key. Vui lòng nhập khóa trong Cài đặt hoặc cấu hình GEMINI_API_KEY."
        : "Chưa cấu hình API Key cho OpenAI-compatible. Vui lòng nhập khóa trong Cài đặt hoặc cấu hình OPENAI_API_KEY."
    );
  }

  const model =
    settings?.ai_model ||
    getDefaultAIModel(provider);

  const baseUrl =
    settings?.custom_base_url ||
    process.env.OPENAI_BASE_URL ||
    "https://api.openai.com/v1";

  const environmentBaseUrl = process.env.OPENAI_BASE_URL || "https://api.openai.com/v1";
  if (provider === "openai-compatible" && !settings?.encrypted_api_key &&
      baseUrl.replace(/\/+$/, "") !== environmentBaseUrl.replace(/\/+$/, "")) {
    throw new AIConfigError("Vui lòng nhập API Key cá nhân khi dùng Base URL khác cấu hình server.");
  }

  return { provider, model, apiKey, baseUrl };
}

async function requestAI(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, { ...init, signal: AbortSignal.timeout(60_000) });
  } catch (error) {
    const timedOut = error instanceof Error &&
      (error.name === "TimeoutError" || error.name === "AbortError");
    throw new AIRequestError(
      timedOut
        ? "AI phản hồi quá lâu. Vui lòng thử lại."
        : "Không thể kết nối dịch vụ AI. Vui lòng kiểm tra kết nối mạng.",
      timedOut ? 504 : 503
    );
  }
}

async function throwAPIError(res: Response, provider: string, apiKey: string): Promise<never> {
  const body = await res.json().catch(() => null);
  const rawMessage = typeof body?.error?.message === "string" ? body.error.message : "";
  const message = rawMessage
    .split(apiKey).join("[REDACTED]")
    .split(encodeURIComponent(apiKey)).join("[REDACTED]")
    .slice(0, 300);
  throw new AIRequestError(`${provider} lỗi (${res.status})${message ? `: ${message}` : ""}`, res.status);
}

async function callGemini(
  config: ResolvedAIConfig,
  systemPrompt: string,
  userPrompt: string,
  expectJson: boolean
): Promise<string> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    config.model
  )}:generateContent`;

  const payload: Record<string, unknown> = {
    system_instruction: {
      parts: [{ text: systemPrompt }],
    },
    contents: [
      {
        role: "user",
        parts: [{ text: userPrompt }],
      },
    ],
    generationConfig: {
      ...(expectJson ? { responseMimeType: "application/json" } : {}),
    },
  };

  const res = await requestAI(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": config.apiKey },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    await throwAPIError(res, "Gemini API", config.apiKey);
  }

  const data = (await res.json()) as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string; thought?: boolean }> };
    }>;
  };
  const text = data.candidates?.[0]?.content?.parts
    ?.filter((p) => !p.thought)
    ?.map((p) => p.text || "")
    .join("")
    .trim();

  if (!text) {
    throw new AIRequestError("AI trả về phản hồi trống");
  }
  return text;
}

async function callOpenAICompatible(
  config: ResolvedAIConfig,
  systemPrompt: string,
  userPrompt: string,
  expectJson: boolean
): Promise<string> {
  const base = (config.baseUrl || "https://api.openai.com/v1").replace(/\/+$/, "");
  const url = `${base}/chat/completions`;

  const payload: Record<string, unknown> = {
    model: config.model,
    temperature: expectJson ? 0.25 : 0.4,
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt },
    ],
    ...(expectJson ? { response_format: { type: "json_object" } } : {}),
  };

  const res = await requestAI(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${config.apiKey}`,
    },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    await throwAPIError(res, "AI API", config.apiKey);
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const text = data.choices?.[0]?.message?.content?.trim();
  if (!text) {
    throw new AIRequestError("AI trả về phản hồi trống");
  }
  return text;
}

async function callWithRetry(
  config: ResolvedAIConfig,
  systemPrompt: string,
  userPrompt: string,
  expectJson: boolean,
  maxRetries = 3
): Promise<string> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    await throttleRequest();
    try {
      return config.provider === "gemini"
        ? await callGemini(config, systemPrompt, userPrompt, expectJson)
        : await callOpenAICompatible(config, systemPrompt, userPrompt, expectJson);
    } catch (err) {
      lastError = err;
      const status = err instanceof AIRequestError ? err.status : undefined;
      const retryable =
        status === 429 ||
        status === 500 ||
        status === 502 ||
        status === 503 ||
        status === 504 ||
        status === undefined;

      if (!retryable || attempt === maxRetries) {
        throw err;
      }

      const backoffMs = Math.min(8000, 1200 * Math.pow(2, attempt));
      await new Promise((resolve) => setTimeout(resolve, backoffMs));
    }
  }
  throw lastError;
}

function extractJsonString(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced) {
    return fenced[1].trim();
  }
  const firstBrace = trimmed.indexOf("{");
  const lastBrace = trimmed.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }
  return trimmed;
}

export async function generateText(
  userId: string,
  systemPrompt: string,
  userPrompt: string
): Promise<string> {
  const config = await resolveUserAIConfig(userId);
  return callWithRetry(config, systemPrompt, userPrompt, false);
}

export async function generateJSON<T>(
  userId: string,
  systemPrompt: string,
  userPrompt: string,
  schema?: { parse(value: unknown): T }
): Promise<T> {
  const config = await resolveUserAIConfig(userId);
  const raw = await callWithRetry(config, systemPrompt, userPrompt, true);
  const jsonStr = extractJsonString(raw);
  try {
    const value: unknown = JSON.parse(jsonStr);
    return schema ? schema.parse(value) : value as T;
  } catch {
    throw new AIRequestError(
      "AI trả về dữ liệu không đúng cấu trúc yêu cầu. Vui lòng thử lại."
    );
  }
}
