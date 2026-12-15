import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { AIConfigError, AIRequestError, generateText, resolveUserAIConfig } from "@/lib/ai/client";

export async function POST() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });

  try {
    const config = await resolveUserAIConfig(user.id);
    await generateText(user.id, "Reply briefly.", "Reply with OK.");
    return NextResponse.json({ ok: true, provider: config.provider, model: config.model });
  } catch (error) {
    if (error instanceof AIConfigError || error instanceof AIRequestError) {
      return NextResponse.json({ error: error.message }, { status: error instanceof AIConfigError ? 400 : 502 });
    }
    return NextResponse.json({ error: "Không thể kiểm tra kết nối AI lúc này" }, { status: 500 });
  }
}
