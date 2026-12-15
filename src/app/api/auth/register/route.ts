import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb, withTransaction } from "@/lib/db";
import { generateId, hashPassword } from "@/lib/crypto";
import { createSession } from "@/lib/auth";
import { getDefaultAIModel, getDefaultAIProvider } from "@/lib/ai/config";
import { wantsSessionToken } from "@/lib/cors";

const registerSchema = z.object({
  name: z.string().trim().min(2, "Tên phải có ít nhất 2 ký tự").max(80),
  email: z.string().trim().email("Email không hợp lệ").toLowerCase(),
  password: z.string().min(6, "Mật khẩu tối thiểu 6 ký tự").max(128),
});

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = registerSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Dữ liệu không hợp lệ" },
        { status: 400 }
      );
    }

    const { name, email, password } = parsed.data;
    const db = getDb();

    const existing = await db
      .prepare("SELECT id FROM users WHERE email = ?")
      .get(email);
    if (existing) {
      return NextResponse.json(
        { error: "Email này đã được đăng ký" },
        { status: 409 }
      );
    }

    const userId = generateId();
    const passwordHash = hashPassword(password);

    await withTransaction(async () => {
      await db.prepare(
        "INSERT INTO users (id, email, name, password_hash) VALUES (?, ?, ?, ?)"
      ).run(userId, email, name, passwordHash);

      await db.prepare(
        `INSERT INTO user_settings (id, user_id, ai_provider, ai_model)
         VALUES (?, ?, ?, ?)`
      ).run(
        generateId(),
        userId,
        getDefaultAIProvider(),
        getDefaultAIModel(getDefaultAIProvider())
      );
    });

    const sessionToken = await createSession(userId);

    return NextResponse.json({
      user: { id: userId, email, name, role: "user" },
      ...(wantsSessionToken(request) ? { sessionToken } : {}),
    });
  } catch (err) {
    console.error("Register error:", err);
    return NextResponse.json(
      { error: "Lỗi máy chủ khi đăng ký" },
      { status: 500 }
    );
  }
}
