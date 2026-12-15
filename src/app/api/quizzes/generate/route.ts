import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getDb, withTransaction } from "@/lib/db";
import { generateId } from "@/lib/crypto";
import { AIConfigError, AIRequestError } from "@/lib/ai/client";
import { generateQuizContent } from "@/lib/ai/study-engine";
import { safeJsonParse } from "@/lib/utils";

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }

  try {
    const body = await request.json();
    const lessonId: string | undefined = body.lessonId;
    const projectId: string | undefined = body.projectId;
    const quizType: "lesson" | "comprehensive" =
      body.quizType === "comprehensive" ? "comprehensive" : "lesson";
    const questionCount = Math.min(
      15,
      Math.max(5, Number(body.questionCount) || (quizType === "comprehensive" ? 10 : 6))
    );

    const db = getDb();
    let targetProjectId = projectId || "";
    let contextTitle = "";
    let sourceContent = "";

    if (quizType === "lesson") {
      if (!lessonId) {
        return NextResponse.json(
          { error: "Thiếu lessonId để tạo bài kiểm tra" },
          { status: 400 }
        );
      }

      const lesson = await db
        .prepare(
          `SELECT l.*, p.user_id, p.subject
           FROM lessons l
           JOIN study_projects p ON p.id = l.project_id
           WHERE l.id = ? AND p.user_id = ?`
        )
        .get(lessonId, user.id) as Record<string, unknown> | undefined;

      if (!lesson) {
        return NextResponse.json(
          { error: "Không tìm thấy bài học" },
          { status: 404 }
        );
      }

      targetProjectId = lesson.project_id as string;
      contextTitle = lesson.title as string;
      sourceContent = JSON.stringify({
        title: lesson.title,
        objectives: safeJsonParse(lesson.objectives_json as string, []),
        key_points: safeJsonParse(lesson.key_points_json as string, []),
        detailed_sections: safeJsonParse(
          lesson.detailed_sections_json as string,
          []
        ),
        key_concepts: safeJsonParse(lesson.key_concepts_json as string, []),
        takeaways: safeJsonParse(lesson.takeaways_json as string, []),
        summary: lesson.summary,
      });
    } else {
      if (!projectId) {
        return NextResponse.json(
          { error: "Thiếu projectId để tạo bài kiểm tra tổng hợp" },
          { status: 400 }
        );
      }

      const project = await db
        .prepare("SELECT * FROM study_projects WHERE id = ? AND user_id = ?")
        .get(projectId, user.id) as Record<string, unknown> | undefined;

      if (!project) {
        return NextResponse.json(
          { error: "Không tìm thấy dự án" },
          { status: 404 }
        );
      }

      targetProjectId = projectId;
      contextTitle = `Kiểm tra tổng hợp – ${project.title}`;

      const chunks = await db
        .prepare(
          `SELECT section_title, content FROM document_chunks
           WHERE project_id = ? ORDER BY chunk_index ASC LIMIT 12`
        )
        .all(projectId) as Array<{ section_title: string; content: string }>;

      sourceContent = [
        project.analysis_json ? `Phân tích tổng quan:\n${project.analysis_json}` : "",
        chunks
          .map((c) => `### ${c.section_title}\n${c.content.slice(0, 2200)}`)
          .join("\n\n"),
      ]
        .filter(Boolean)
        .join("\n\n");
    }

    const generated = await generateQuizContent(
      user.id,
      contextTitle,
      sourceContent,
      quizType,
      questionCount
    );

    return await withTransaction(async () => {
      const quizId = generateId();
      const questions = generated.questions || [];

      await db.prepare(
        `INSERT INTO quizzes (id, lesson_id, project_id, title, quiz_type, total_questions)
         VALUES (?, ?, ?, ?, ?, ?)`
      ).run(
        quizId,
        quizType === "lesson" ? lessonId || null : null,
        targetProjectId,
        generated.title || contextTitle,
        quizType,
        questions.length
      );

      const insertQ = db.prepare(
        `INSERT INTO quiz_questions (
          id, quiz_id, question_index, question_type, difficulty,
          topic_tag, question_text, options_json, correct_answer, explanation
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );

      for (const [idx, q] of questions.entries()) {
        await insertQ.run(
          generateId(),
          quizId,
          idx + 1,
          q.question_type || "multiple_choice",
          q.difficulty || "medium",
          q.topic_tag || "Tổng quát",
          q.question_text,
          JSON.stringify(Array.isArray(q.options) ? q.options : []),
          String(q.correct_answer ?? ""),
          q.explanation || ""
        );
      }

      return NextResponse.json({
        quizId,
        title: generated.title || contextTitle,
        total_questions: questions.length,
      });
    });
  } catch (err) {
    console.error("Generate quiz error:", err);
    if (err instanceof AIConfigError) {
      return NextResponse.json({ error: err.message, code: "NO_API_KEY" }, { status: 400 });
    }
    if (err instanceof AIRequestError) {
      return NextResponse.json({ error: err.message }, { status: 502 });
    }
    return NextResponse.json(
      { error: "Lỗi máy chủ khi tạo bài kiểm tra" },
      { status: 500 }
    );
  }
}
