import { cookies, headers } from "next/headers";
import { getDb } from "@/lib/db";
import { generateToken } from "@/lib/crypto";
import { readSessionUser, type SessionUser } from "@/lib/session-store";
export type { SessionUser } from "@/lib/session-store";

export const SESSION_COOKIE_NAME = "study_planner_session";
const SESSION_TTL_DAYS = 14;

async function requestSessionToken(): Promise<string | undefined> {
  const authorization = (await headers()).get("Authorization");
  if (authorization !== null) return authorization.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
  return (await cookies()).get(SESSION_COOKIE_NAME)?.value;
}

export async function createSession(userId: string): Promise<string> {
  const db = getDb();
  const token = generateToken();
  const expiresAt = new Date(
    Date.now() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000
  ).toISOString();

  const result = await db.prepare(
    "INSERT INTO sessions (token, user_id, expires_at) SELECT ?, id, ? FROM users WHERE id = ? AND is_banned = 0"
  ).run(token, expiresAt, userId);
  if (!result.changes) throw new Error("Tài khoản không còn hoạt động.");

  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_TTL_DAYS * 24 * 60 * 60,
  });

  return token;
}

export async function destroySession(): Promise<void> {
  const cookieStore = await cookies();
  const token = await requestSessionToken();
  if (token) {
    const db = getDb();
    await db.prepare("DELETE FROM sessions WHERE token = ?").run(token);
  }
  cookieStore.delete(SESSION_COOKIE_NAME);
}

export async function getCurrentUser(): Promise<SessionUser | null> {
  const token = await requestSessionToken();
  if (!token) return null;

  return readSessionUser(token);
}
