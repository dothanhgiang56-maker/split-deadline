import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { generateId } from "@/lib/crypto";
import { gradeOpenEndedAnswers } from "@/lib/ai/study-engine";
import { z } from "zod";

function normalizeAnswer(str: string): string {
  return str
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export async function POST(
  request: Request,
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
      `SELECT q.*, p.user_id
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

  const parsed = z.object({ answers: z.record(z.string().max(10000)).optional().default({}) })
    .safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Câu trả lời không hợp lệ" }, { status: 400 });
  const answers = parsed.data.answers;

  const questions = await db
    .prepare(
      `SELECT * FROM quiz_questions
       WHERE quiz_id = ?
       ORDER BY question_index ASC`
    )
    .all(quizId) as Array<{
    id: string;
    question_index: number;
    question_type: string;
    difficulty: string;
    topic_tag: string;
    question_text: string;
    correct_answer: string;
    explanation: string;
  }>;

  if (questions.length === 0) {
    return NextResponse.json(
      { error: "Bài kiểm tra không có câu hỏi" },
      { status: 400 }
    );
  }

  // First pass: deterministic grading & collect open-ended answers needing semantic AI check
  const needAiCheck: Array<{
    question_id: string;
    question_text: string;
    correct_answer: string;
    user_answer: string;
  }> = [];

  const preliminary = questions.map((q) => {
    const userAns = String(answers[q.id] ?? "").trim();
    const normUser = normalizeAnswer(userAns);
    const normCorrect = normalizeAnswer(q.correct_answer);

    if (q.question_type === "multiple_choice" || q.question_type === "true_false") {
      const isCorrect = normUser.length > 0 && normUser === normCorrect;
      return { q, userAns, isCorrect, pendingAi: false };
    }

    // fill_blank or short_answer
    if (!normUser) {
      return { q, userAns, isCorrect: false, pendingAi: false };
    }

    if (
      normUser === normCorrect
    ) {
      return { q, userAns, isCorrect: true, pendingAi: false };
    }

    needAiCheck.push({
      question_id: q.id,
      question_text: q.question_text,
      correct_answer: q.correct_answer,
      user_answer: userAns,
    });
    return { q, userAns, isCorrect: false, pendingAi: true };
  });

  // Semantic AI grading for open-ended answers (falls back cleanly if AI fails)
  let aiGraded: Record<string, { is_correct: boolean; feedback: string }> = {};
  if (needAiCheck.length > 0) {
    try {
      aiGraded = await gradeOpenEndedAnswers(user.id, needAiCheck);
    } catch {
      aiGraded = {};
    }
  }

  const results = preliminary.map((item) => {
    const aiRes = aiGraded[item.q.id];
    const isCorrect = item.pendingAi
      ? Boolean(aiRes?.is_correct)
      : item.isCorrect;

    return {
      question_id: item.q.id,
      question_index: item.q.question_index,
      question_type: item.q.question_type,
      difficulty: item.q.difficulty,
      topic_tag: item.q.topic_tag,
      question_text: item.q.question_text,
      user_answer: item.userAns,
      correct_answer: item.q.correct_answer,
      is_correct: isCorrect,
      explanation: item.q.explanation,
      ai_feedback: aiRes?.feedback || null,
    };
  });

  const correctCount = results.filter((r) => r.is_correct).length;
  const score = Math.round((correctCount / results.length) * 100);

  const weakTopicCounts = new Map<string, number>();
  for (const r of results) {
    if (!r.is_correct && r.topic_tag) {
      weakTopicCounts.set(
        r.topic_tag,
        (weakTopicCounts.get(r.topic_tag) || 0) + 1
      );
    }
  }
  const weakTopics = Array.from(weakTopicCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([topic]) => topic);

  let feedback = "";
  if (score >= 90) {
    feedback =
      "Xuất sắc! Bạn đã nắm rất vững kiến thức của phần này và sẵn sàng chuyển sang nội dung tiếp theo.";
  } else if (score >= 70) {
    feedback =
      weakTopics.length > 0
        ? `Khá tốt! Bạn đạt ${score}/100. Nên xem lại nhanh các phần: ${weakTopics.join(", ")}.`
        : `Khá tốt! Bạn đạt ${score}/100.`;
  } else {
    feedback =
      weakTopics.length > 0
        ? `Bạn đạt ${score}/100. Cần ôn tập kỹ lại các kiến thức còn yếu: ${weakTopics.join(", ")} trước khi học tiếp.`
        : `Bạn đạt ${score}/100. Hãy đọc lại bài giảng và làm lại bài kiểm tra để củng cố kiến thức.`;
  }

  const attemptId = generateId();
  await db.prepare(
    `INSERT INTO quiz_attempts (
      id, quiz_id, user_id, project_id, answers_json, results_json,
      score, max_score, weak_topics_json, feedback
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 100, ?, ?)`
  ).run(
    attemptId,
    quizId,
    user.id,
    quiz.project_id as string,
    JSON.stringify(answers),
    JSON.stringify(results),
    score,
    JSON.stringify(weakTopics),
    feedback
  );

  await db.prepare(
    `INSERT INTO learning_progress (
      id, user_id, project_id, event_type, minutes_spent, metadata_json
    ) VALUES (?, ?, ?, 'quiz_completed', 10, ?)`
  ).run(
    generateId(),
    user.id,
    quiz.project_id as string,
    JSON.stringify({ quizId, attemptId, score, weakTopics })
  );

  return NextResponse.json({
    attemptId,
    score,
    correctCount,
    totalQuestions: results.length,
    weakTopics,
    feedback,
    results,
  });
}
