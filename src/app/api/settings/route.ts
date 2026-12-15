import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { encryptSecret, generateId } from "@/lib/crypto";
import { z } from "zod";
import { getDefaultAIModel, getDefaultAIProvider, getEnvironmentAPIKey, type AIProviderType } from "@/lib/ai/config";

const settingsSchema = z.object({
  ai_provider: z.enum(["gemini", "openai-compatible"]),
  ai_model: z.string().trim().max(160).optional().default(""),
  custom_base_url: z.string().trim().max(2048).refine((value) => {
    if (!value) return true;
    try {
      const url = new URL(value);
      return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password && !url.search && !url.hash;
    } catch { return false; }
  }, "Base URL phải là địa chỉ HTTP/HTTPS hợp lệ, không chứa thông tin đăng nhập hoặc query.").optional().default(""),
  api_key: z.string().trim().max(4096).optional(),
  clear_api_key: z.boolean().optional(),
  theme: z.enum(["light", "dark"]).optional().default("light"),
  daily_reminder: z.boolean().optional().default(true),
});

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }

  const db = getDb();
  const row = await db
    .prepare(
      `SELECT ai_provider, ai_model, encrypted_api_key, custom_base_url, theme, daily_reminder
       FROM user_settings WHERE user_id = ?`
    )
    .get(user.id) as
    | {
        ai_provider: string;
        ai_model: string;
        encrypted_api_key: string | null;
        custom_base_url: string | null;
        theme: string;
        daily_reminder: number;
      }
    | undefined;

  const provider: AIProviderType = row?.ai_provider === "gemini" || row?.ai_provider === "openai-compatible"
    ? row.ai_provider : getDefaultAIProvider();

  return NextResponse.json({
    settings: {
      ai_provider: provider,
      ai_model: row?.ai_model || getDefaultAIModel(provider),
      custom_base_url: row?.custom_base_url || process.env.OPENAI_BASE_URL || "https://api.openai.com/v1",
      theme: row?.theme || "light",
      daily_reminder: Boolean(row?.daily_reminder ?? 1),
      has_custom_api_key: Boolean(row?.encrypted_api_key),
      has_env_api_key: Boolean(getEnvironmentAPIKey(provider)),
      env_api_keys: {
        gemini: Boolean(getEnvironmentAPIKey("gemini")),
        "openai-compatible": Boolean(getEnvironmentAPIKey("openai-compatible")),
      },
    },
  });
}

export async function PUT(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }

  const parsed = settingsSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Cài đặt không hợp lệ" }, { status: 400 });
  }
  const body = parsed.data;
  const aiProvider = body.ai_provider;
  const aiModel =
    String(body.ai_model || "").trim() ||
    getDefaultAIModel(aiProvider);
  const customBaseUrl = String(body.custom_base_url || "").trim();
  const theme = body.theme === "dark" ? "dark" : "light";
  const dailyReminder = body.daily_reminder ? 1 : 0;

  const db = getDb();
  const existing = await db
    .prepare("SELECT id, ai_provider, encrypted_api_key FROM user_settings WHERE user_id = ?")
    .get(user.id) as { id: string; ai_provider: string; encrypted_api_key: string | null } | undefined;

  let encryptedKey = existing?.ai_provider === aiProvider ? existing.encrypted_api_key : null;
  if (body.clear_api_key === true) {
    encryptedKey = null;
  } else if (typeof body.api_key === "string" && body.api_key.trim().length > 0) {
    encryptedKey = encryptSecret(body.api_key.trim());
  }

  if (existing) {
    await db.prepare(
      `UPDATE user_settings
       SET ai_provider = ?, ai_model = ?, encrypted_api_key = ?,
           custom_base_url = ?, theme = ?, daily_reminder = ?,
           updated_at = datetime('now')
       WHERE user_id = ?`
    ).run(
      aiProvider,
      aiModel,
      encryptedKey,
      customBaseUrl,
      theme,
      dailyReminder,
      user.id
    );
  } else {
    await db.prepare(
      `INSERT INTO user_settings (
        id, user_id, ai_provider, ai_model, encrypted_api_key,
        custom_base_url, theme, daily_reminder
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      generateId(),
      user.id,
      aiProvider,
      aiModel,
      encryptedKey,
      customBaseUrl,
      theme,
      dailyReminder
    );
  }

  return NextResponse.json({
    ok: true,
    has_custom_api_key: Boolean(encryptedKey),
  });
}
