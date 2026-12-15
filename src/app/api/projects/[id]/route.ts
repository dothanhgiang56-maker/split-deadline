import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { computeAvailableStudyDates, safeJsonParse } from "@/lib/utils";
import { projectSchema } from "@/lib/project-validation";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }

  const { id } = await context.params;
  const db = getDb();

  const project = await db
    .prepare("SELECT * FROM study_projects WHERE id = ? AND user_id = ?")
    .get(id, user.id) as Record<string, unknown> | undefined;

  if (!project) {
    return NextResponse.json({ error: "Không tìm thấy dự án" }, { status: 404 });
  }

  const documents = await db
    .prepare(
      `SELECT id, original_name, mime_type, file_size, status, page_count, word_count, error_message, created_at,
        (SELECT COUNT(*) FROM document_chunks c WHERE c.document_id = documents.id) AS chunk_count
       FROM documents
       WHERE project_id = ?
       ORDER BY created_at ASC`
    )
    .all(id);

  const activePlan = await db
    .prepare(
      `SELECT * FROM study_plans
       WHERE project_id = ? AND is_active = 1
       ORDER BY version DESC LIMIT 1`
    )
    .get(id) as Record<string, unknown> | undefined;

  let studyDays: Array<Record<string, unknown>> = [];
  if (activePlan) {
    const rawDays = await db
      .prepare(
        `SELECT d.*,
          (SELECT l.id FROM lessons l WHERE l.study_day_id = d.id LIMIT 1) AS lesson_id
         FROM study_days d
         WHERE d.plan_id = ?
         ORDER BY d.day_number ASC`
      )
      .all(activePlan.id as string) as Array<Record<string, unknown>>;

    studyDays = rawDays.map((d) => ({
      ...d,
      topics: safeJsonParse<string[]>(d.topics_json as string, []),
      objectives: safeJsonParse<string[]>(d.objectives_json as string, []),
      source_chunk_ids: safeJsonParse<string[]>(d.source_chunk_ids_json as string, []),
    }));
  }

  const quizzes = await db
    .prepare(
      `SELECT q.*,
        (SELECT MAX(a.score) FROM quiz_attempts a WHERE a.quiz_id = q.id AND a.user_id = ?) AS best_score,
        (SELECT COUNT(*) FROM quiz_attempts a WHERE a.quiz_id = q.id AND a.user_id = ?) AS attempt_count
       FROM quizzes q
       WHERE q.project_id = ?
       ORDER BY q.created_at DESC`
    )
    .all(user.id, user.id, id);

  const offDays = safeJsonParse<string[]>(project.off_days_json as string, []);
  const availableDates = computeAvailableStudyDates(
    project.start_date as string,
    project.deadline as string,
    offDays
  );

  return NextResponse.json({
    project: {
      ...project,
      off_days: offDays,
      analysis: safeJsonParse(project.analysis_json as string, null),
      available_study_days: availableDates.length,
    },
    documents,
    activePlan: activePlan || null,
    studyDays,
    quizzes,
  });
}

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
    .prepare("SELECT * FROM study_projects WHERE id = ? AND user_id = ?")
    .get(id, user.id);

  if (!existing) {
    return NextResponse.json({ error: "Không tìm thấy dự án" }, { status: 404 });
  }

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "Dữ liệu dự án không hợp lệ" }, { status: 400 });
  }
  const existingRow = existing as Record<string, unknown>;
  const parsed = projectSchema.safeParse({
    ...existingRow,
    off_days: safeJsonParse<string[]>(existingRow.off_days_json as string, []),
    ...body,
    hours_per_day: Number(body.hours_per_day ?? existingRow.hours_per_day),
  });
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Dữ liệu dự án không hợp lệ" }, { status: 400 });
  }
  const data = parsed.data;

  await db.prepare(
    `UPDATE study_projects
     SET title = ?, subject = ?, description = ?, start_date = ?, deadline = ?,
         hours_per_day = ?, knowledge_level = ?, off_days_json = ?,
         updated_at = datetime('now')
     WHERE id = ? AND user_id = ?`
  ).run(
    data.title,
    data.subject,
    data.description,
    data.start_date,
    data.deadline,
    data.hours_per_day,
    data.knowledge_level,
    JSON.stringify(data.off_days),
    id,
    user.id
  );

  return NextResponse.json({ ok: true });
}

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
  const result = await db
    .prepare("DELETE FROM study_projects WHERE id = ? AND user_id = ?")
    .run(id, user.id);

  if (result.changes === 0) {
    return NextResponse.json({ error: "Không tìm thấy dự án" }, { status: 404 });
  }

  return NextResponse.json({ ok: true });
}
