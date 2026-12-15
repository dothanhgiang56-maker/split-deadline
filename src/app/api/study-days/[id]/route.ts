import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { generateId } from "@/lib/crypto";
import { z } from "zod";
import { isISODate } from "@/lib/utils";

const updateDaySchema = z.object({
  title: z.string().trim().min(1).max(500).optional(),
  study_date: z.string().refine(isISODate, "Ngày học không hợp lệ").optional(),
  estimated_hours: z.coerce.number().finite().positive().max(16).optional(),
  difficulty: z.enum(["basic", "intermediate", "advanced"]).optional(),
  status: z.enum(["not_started", "in_progress", "completed"]).optional(),
  notes: z.string().max(20000).optional(),
  topics: z.array(z.string()).optional(),
  objectives: z.array(z.string()).optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }

  const { id } = await context.params;
  const db = getDb();

  const existing = await db
    .prepare(
      `SELECT d.*, p.user_id
       FROM study_days d
       JOIN study_projects p ON p.id = d.project_id
       WHERE d.id = ? AND p.user_id = ?`
    )
    .get(id, user.id) as Record<string, unknown> | undefined;

  if (!existing) {
    return NextResponse.json({ error: "Không tìm thấy ngày học" }, { status: 404 });
  }

  const parsed = updateDaySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message || "Ngày học không hợp lệ" }, { status: 400 });
  const body = parsed.data;

  const title = body.title ?? String(existing.title);
  const studyDate = body.study_date ?? String(existing.study_date);
  const estimatedHours =
    body.estimated_hours !== undefined
      ? Number(body.estimated_hours)
      : Number(existing.estimated_hours);
  const difficulty = body.difficulty ?? String(existing.difficulty);
  const status = body.status ?? String(existing.status);
  const notes = body.notes ?? String(existing.notes ?? "");
  const topicsJson =
    body.topics !== undefined
      ? JSON.stringify(body.topics)
      : (existing.topics_json as string);
  const objectivesJson =
    body.objectives !== undefined
      ? JSON.stringify(body.objectives)
      : (existing.objectives_json as string);

  await db.prepare(
    `UPDATE study_days
     SET title = ?, study_date = ?, estimated_hours = ?, difficulty = ?,
         status = ?, notes = ?, topics_json = ?, objectives_json = ?,
         updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    title,
    studyDate,
    estimatedHours,
    difficulty,
    status,
    notes,
    topicsJson,
    objectivesJson,
    id
  );

  // Record learning progress event when status changes
  if (body.status && body.status !== existing.status) {
    await db.prepare(
      `INSERT INTO learning_progress (
        id, user_id, project_id, study_day_id, event_type, minutes_spent, metadata_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(
      generateId(),
      user.id,
      existing.project_id as string,
      id,
      body.status === "completed" ? "day_completed" : "day_status_updated",
      body.status === "completed" ? Math.round(estimatedHours * 60) : 0,
      JSON.stringify({ from: existing.status, to: body.status })
    );
  }

  return NextResponse.json({ ok: true });
}
