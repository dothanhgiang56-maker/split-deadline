import { getDb } from "@/lib/db";

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  created_at: string;
  role: "admin" | "user";
}

export async function readSessionUser(token: string): Promise<SessionUser | null> {
  const db = getDb();
  const row = await db.prepare(`SELECT u.id, u.email, u.name, u.created_at, u.role, u.is_banned, s.expires_at
    FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ?`).get(token) as
    (SessionUser & { is_banned: number; expires_at: string }) | undefined;
  if (!row) return null;
  const expiration = new Date(row.expires_at).getTime();
  if (row.is_banned || !Number.isFinite(expiration) || expiration <= Date.now()) {
    await db.prepare("DELETE FROM sessions WHERE token = ?").run(token);
    return null;
  }
  return { id: row.id, email: row.email, name: row.name, created_at: row.created_at, role: row.role };
}
