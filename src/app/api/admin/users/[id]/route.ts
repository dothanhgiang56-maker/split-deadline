import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { AdminActionError, setUserBan } from "@/lib/admin";

const schema = z.object({ banned: z.boolean(), reason: z.string().trim().max(500).optional().default("") }).strict();

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  if (user.role !== "admin") return NextResponse.json({ error: "Bạn không có quyền quản trị." }, { status: 403 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Yêu cầu khóa tài khoản không hợp lệ." }, { status: 400 });
  const { id } = await context.params;
  try {
    await setUserBan(user.id, id, parsed.data.banned, parsed.data.reason);
    return NextResponse.json({ ok: true, banned: parsed.data.banned });
  } catch (error) {
    if (error instanceof AdminActionError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error("Admin action failed");
    return NextResponse.json({ error: "Không thể cập nhật tài khoản lúc này." }, { status: 500 });
  }
}
