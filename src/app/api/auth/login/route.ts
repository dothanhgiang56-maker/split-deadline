import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { verifyPassword } from "@/lib/crypto";
import { createSession } from "@/lib/auth";
import { wantsSessionToken } from "@/lib/cors";

const loginSchema = z.object({
  email: z.string().trim().email("Email không hợp lệ").toLowerCase(),
  password: z.string().min(1, "Vui lòng nhập mật khẩu"),
});

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Dữ liệu không hợp lệ" },
        { status: 400 }
      );
    }

    const { email, password } = parsed.data;
    const db = getDb();

    const user = await db
      .prepare(
        "SELECT id, email, name, password_hash, role, is_banned FROM users WHERE email = ?"
      )
      .get(email) as
      | { id: string; email: string; name: string; password_hash: string; role: string; is_banned: number }
      | undefined;

    if (!user || !verifyPassword(password, user.password_hash)) {
      return NextResponse.json(
        { error: "Email hoặc mật khẩu không chính xác" },
        { status: 401 }
      );
    }

    if (user.is_banned) {
      return NextResponse.json({ error: "Tài khoản đã bị quản trị viên khóa.", code: "ACCOUNT_BANNED" }, { status: 403 });
    }

    const sessionToken = await createSession(user.id);

    return NextResponse.json({
      user: { id: user.id, email: user.email, name: user.name, role: user.role },
      ...(wantsSessionToken(request) ? { sessionToken } : {}),
    });
  } catch (err) {
    console.error("Login error:", err);
    return NextResponse.json(
      { error: "Lỗi máy chủ khi đăng nhập" },
      { status: 500 }
    );
  }
}
