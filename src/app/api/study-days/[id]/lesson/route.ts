import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { generateId } from "@/lib/crypto";
import { AIConfigError, AIRequestError } from "@/lib/ai/client";
import {
  generateLessonContent,
  type DocumentChunkRecord,
} from "@/lib/ai/study-engine";
import { safeJsonParse } from "@/lib/utils";

function formatLessonRow(row: Record<string, unknown>) {
  return {
    id: row.id,
    study_day_id: row.study_day_id,
    project_id: row.project_id,
    title: row.title,
    objectives: safeJsonParse<string[]>(row.objectives_json as string, []),
    key_points: safeJsonParse<string[]>(row.key_points_json as string, []),
    detailed_sections: safeJsonParse<
      Array<{ heading: string; content: string; source_basis: string }>
    >(row.detailed_sections_json as string, []),
    key_concepts: safeJsonParse<Array<{ term: string; definition: string }>>(
      row.key_concepts_json as string,
      []
    ),
    examples: safeJsonParse<Array<{ title: string; description: string }>>(
      row.examples_json as string,
      []
    ),
    takeaways: safeJsonParse<string[]>(row.takeaways_json as string, []),
    summary: row.summary,
    external_notes: safeJsonParse<
      Array<{ topic: string; explanation: string }>
    >(row.external_notes_json as string, []),
    bookmarks: safeJsonParse<string[]>(row.bookmarks_json as string, []),
    created_at: row.created_at,
  };
}

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }

  const { id: studyDayId } = await context.params;
  const db = getDb();

  const day = await db
    .prepare(
      `SELECT d.*, p.subject, p.title AS project_title, p.knowledge_level, p.deadline
       FROM study_days d
       JOIN study_projects p ON p.id = d.project_id
       WHERE d.id = ? AND p.user_id = ?`
    )
    .get(studyDayId, user.id) as Record<string, unknown> | undefined;

  if (!day) {
    return NextResponse.json({ error: "Không tìm thấy ngày học" }, { status: 404 });
  }

  const url = new URL(request.url);
  const regenerate = url.searchParams.get("regenerate") === "true";

  const existingLesson = await db
    .prepare("SELECT * FROM lessons WHERE study_day_id = ?")
    .get(studyDayId) as Record<string, unknown> | undefined;

  const existingQuizzes = existingLesson
    ? await db
        .prepare(
          `SELECT q.*,
            (SELECT MAX(a.score) FROM quiz_attempts a WHERE a.quiz_id = q.id AND a.user_id = ?) AS best_score
           FROM quizzes q WHERE q.lesson_id = ? ORDER BY q.created_at DESC`
        )
        .all(user.id, existingLesson.id as string)
    : [];

  if (existingLesson && !regenerate) {
    return NextResponse.json({
      studyDay: {
        ...day,
        topics: safeJsonParse<string[]>(day.topics_json as string, []),
        objectives: safeJsonParse<string[]>(day.objectives_json as string, []),
      },
      lesson: formatLessonRow(existingLesson),
      quizzes: existingQuizzes,
    });
  }

  // Generate lesson grounded in source chunks
  try {
    const chunkIds = safeJsonParse<string[]>(
      day.source_chunk_ids_json as string,
      []
    );
    let relevantChunks: DocumentChunkRecord[] = [];

    if (chunkIds.length > 0) {
      const placeholders = chunkIds.map(() => "?").join(",");
      relevantChunks = await db
        .prepare(
          `SELECT id, document_id, chunk_index, section_title, content, token_estimate
           FROM document_chunks
           WHERE project_id = ? AND id IN (${placeholders})`
        )
        .all(day.project_id as string, ...chunkIds) as unknown as DocumentChunkRecord[];
    }

    if (relevantChunks.length === 0) {
      relevantChunks = await db
        .prepare(
          `SELECT id, document_id, chunk_index, section_title, content, token_estimate
           FROM document_chunks
           WHERE project_id = ?
           ORDER BY chunk_index ASC LIMIT 4`
        )
        .all(day.project_id as string) as unknown as DocumentChunkRecord[];
    }

    const generated = await generateLessonContent(
      user.id,
      {
        title: day.title as string,
        day_type: day.day_type as string,
        topics: safeJsonParse<string[]>(day.topics_json as string, []),
        objectives: safeJsonParse<string[]>(day.objectives_json as string, []),
        difficulty: day.difficulty as string,
      },
      relevantChunks,
      {
        subject: day.subject as string,
        knowledge_level: day.knowledge_level as string,
      }
    );

    let lessonId: string;
    if (existingLesson) {
      lessonId = existingLesson.id as string;
      await db.prepare(
        `UPDATE lessons
         SET title = ?, objectives_json = ?, key_points_json = ?,
             detailed_sections_json = ?, key_concepts_json = ?,
             examples_json = ?, takeaways_json = ?, summary = ?,
             external_notes_json = ?, updated_at = datetime('now')
         WHERE id = ?`
      ).run(
        generated.title || (day.title as string),
        JSON.stringify(generated.objectives || []),
        JSON.stringify(generated.key_points || []),
        JSON.stringify(generated.detailed_sections || []),
        JSON.stringify(generated.key_concepts || []),
        JSON.stringify(generated.examples || []),
        JSON.stringify(generated.takeaways || []),
        generated.summary || "",
        JSON.stringify(generated.external_notes || []),
        lessonId
      );
    } else {
      lessonId = generateId();
      await db.prepare(
        `INSERT INTO lessons (
          id, study_day_id, project_id, title, objectives_json, key_points_json,
          detailed_sections_json, key_concepts_json, examples_json,
          takeaways_json, summary, external_notes_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        lessonId,
        studyDayId,
        day.project_id as string,
        generated.title || (day.title as string),
        JSON.stringify(generated.objectives || []),
        JSON.stringify(generated.key_points || []),
        JSON.stringify(generated.detailed_sections || []),
        JSON.stringify(generated.key_concepts || []),
        JSON.stringify(generated.examples || []),
        JSON.stringify(generated.takeaways || []),
        generated.summary || "",
        JSON.stringify(generated.external_notes || [])
      );
    }

    // Move day status from not_started -> in_progress automatically when opened (never auto-completed!)
    if (day.status === "not_started") {
      await db.prepare(
        "UPDATE study_days SET status = 'in_progress', updated_at = datetime('now') WHERE id = ?"
      ).run(studyDayId);
      day.status = "in_progress";
    }

    const saved = await db
      .prepare("SELECT * FROM lessons WHERE id = ?")
      .get(lessonId) as Record<string, unknown>;

    return NextResponse.json({
      studyDay: {
        ...day,
        topics: safeJsonParse<string[]>(day.topics_json as string, []),
        objectives: safeJsonParse<string[]>(day.objectives_json as string, []),
      },
      lesson: formatLessonRow(saved),
      quizzes: existingQuizzes,
    });
  } catch (err) {
    console.error("Generate lesson error:", err);
    if (err instanceof AIConfigError) {
      return NextResponse.json({ error: err.message, code: "NO_API_KEY" }, { status: 400 });
    }
    if (err instanceof AIRequestError) {
      return NextResponse.json({ error: err.message }, { status: 502 });
    }
    return NextResponse.json(
      { error: "Lỗi máy chủ khi tạo nội dung bài học" },
      { status: 500 }
    );
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }

  const { id: studyDayId } = await context.params;
  const db = getDb();

  const lesson = await db
    .prepare(
      `SELECT l.id
       FROM lessons l
       JOIN study_projects p ON p.id = l.project_id
       WHERE l.study_day_id = ? AND p.user_id = ?`
    )
    .get(studyDayId, user.id) as { id: string } | undefined;

  if (!lesson) {
    return NextResponse.json({ error: "Không tìm thấy bài học" }, { status: 404 });
  }

  const body = await request.json();
  if (Array.isArray(body.bookmarks)) {
    await db.prepare(
      "UPDATE lessons SET bookmarks_json = ?, updated_at = datetime('now') WHERE id = ?"
    ).run(JSON.stringify(body.bookmarks), lesson.id);
  }

  return NextResponse.json({ ok: true });
}
