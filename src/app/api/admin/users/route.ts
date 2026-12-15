import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getDb } from "@/lib/db";

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  if (user.role !== "admin") return NextResponse.json({ error: "Bạn không có quyền quản trị." }, { status: 403 });
  const url = new URL(request.url);
  const search = (url.searchParams.get("search") || "").trim().slice(0, 160);
  const requestedPage = Number(url.searchParams.get("page"));
  const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;
  const term = `%${search.toLowerCase().replace(/[\\%_]/g, "\\$&")}%`;
  const where = "WHERE LOWER(email) LIKE ? ESCAPE '\\' OR LOWER(name) LIKE ? ESCAPE '\\'";
  const db = getDb();
  const count = await db.prepare(`SELECT COUNT(*) AS total FROM users ${where}`).get(term, term) as { total: number };
  const users = await db.prepare(`SELECT id, email, name, role, is_banned, banned_at, ban_reason, created_at
    FROM users ${where} ORDER BY created_at DESC, id LIMIT 30 OFFSET ?`).all(term, term, (page - 1) * 30);
  return NextResponse.json({ users, total: Number(count.total), page, pageSize: 30 });
}
