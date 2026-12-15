// Direct route tests use a session stub; production continues to use real cookies.
import { getDb } from "@/lib/db";
let userId = null;
export async function createSession(id) { userId = id; return "test-session"; }
export async function destroySession() { userId = null; }
export async function getCurrentUser() {
  return userId ? await getDb().prepare("SELECT id, email, name, created_at, role FROM users WHERE id = ? AND is_banned = 0").get(userId) : null;
}
