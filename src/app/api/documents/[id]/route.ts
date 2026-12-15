import fs from "node:fs";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getDb, withTransaction } from "@/lib/db";

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }

  const { id } = await context.params;
  const db = getDb();

  const doc = await db
    .prepare("SELECT id, project_id, storage_path FROM documents WHERE id = ? AND user_id = ?")
    .get(id, user.id) as { id: string; project_id: string; storage_path: string } | undefined;

  if (!doc) {
    return NextResponse.json({ error: "Không tìm thấy tài liệu" }, { status: 404 });
  }

  await withTransaction(async () => {
    await db.prepare("DELETE FROM documents WHERE id = ?").run(id);
    await db.prepare("UPDATE study_projects SET analysis_json = NULL, updated_at = datetime('now') WHERE id = ?").run(doc.project_id);
  });

  if (doc.storage_path && fs.existsSync(doc.storage_path)) {
    try {
      fs.unlinkSync(doc.storage_path);
    } catch {
      // ignore file cleanup errors
    }
  }

  return NextResponse.json({ ok: true });
}
