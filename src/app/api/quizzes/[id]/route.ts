import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { safeJsonParse } from "@/lib/utils";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }

  const { id: quizId } = await context.params;
  const db = getDb();

  const quiz = await db
    .prepare(
      `SELECT q.*, p.title AS project_title, p.subject,
        (SELECT l.study_day_id FROM lessons l WHERE l.id = q.lesson_id) AS study_day_id
       FROM quizzes q
       JOIN study_projects p ON p.id = q.project_id
       WHERE q.id = ? AND p.user_id = ?`
    )
    .get(quizId, user.id) as Record<string, unknown> | undefined;

  if (!quiz) {
    return NextResponse.json(
      { error: "Không tìm thấy bài kiểm tra" },
      { status: 404 }
    );
  }

  // IMPORTANT: Never expose correct_answer or explanation before user submits!
  const rawQuestions = await db
    .prepare(
      `SELECT id, question_index, question_type, difficulty, topic_tag, question_text, options_json
       FROM quiz_questions
       WHERE quiz_id = ?
       ORDER BY question_index ASC`
    )
    .all(quizId) as Array<Record<string, unknown>>;

  const questions = rawQuestions.map((q) => ({
    id: q.id,
    question_index: q.question_index,
    question_type: q.question_type,
    difficulty: q.difficulty,
    topic_tag: q.topic_tag,
    question_text: q.question_text,
    options: safeJsonParse<string[]>(q.options_json as string, []),
  }));

  const rawAttempts = await db
    .prepare(
      `SELECT * FROM quiz_attempts
       WHERE quiz_id = ? AND user_id = ?
       ORDER BY completed_at DESC LIMIT 10`
    )
    .all(quizId, user.id) as Array<Record<string, unknown>>;

  const attempts = rawAttempts.map((a) => ({
    id: a.id,
    score: a.score,
    max_score: a.max_score,
    weak_topics: safeJsonParse<string[]>(a.weak_topics_json as string, []),
    results: safeJsonParse(a.results_json as string, []),
    feedback: a.feedback,
    completed_at: a.completed_at,
  }));

  return NextResponse.json({
    quiz,
    questions,
    attempts,
  });
}
