import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getDb, withTransaction } from "@/lib/db";
import { z } from "zod";
import { generateId } from "@/lib/crypto";
import { AIConfigError, AIRequestError } from "@/lib/ai/client";
import {
  analyzeProjectDocuments,
  generateStudyPlanFromAnalysis,
  type DocumentAnalysis,
  type DocumentChunkRecord,
} from "@/lib/ai/study-engine";
import { computeAvailableStudyDates, safeJsonParse, toISODate } from "@/lib/utils";

const generationSchema = z.object({
  mode: z.enum(["generate", "regenerate", "reschedule"]).optional().default("generate"),
  customInstruction: z.string().trim().max(4000).optional(),
  forceReanalyze: z.boolean().optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }

  const { id: projectId } = await context.params;
  const db = getDb();

  const project = await db
    .prepare("SELECT * FROM study_projects WHERE id = ? AND user_id = ?")
    .get(projectId, user.id) as Record<string, unknown> | undefined;

  if (!project) {
    return NextResponse.json({ error: "Không tìm thấy dự án" }, { status: 404 });
  }

  try {
    const parsed = generationSchema.safeParse(await request.json().catch(() => ({})));
    if (!parsed.success) return NextResponse.json({ error: "Yêu cầu tạo lộ trình không hợp lệ" }, { status: 400 });
    const body = parsed.data;
    const mode = body.mode;
    const customInstruction: string | undefined = body.customInstruction;

    // Fetch real document chunks from DB
    const chunks = await db
      .prepare(
        `SELECT id, document_id, chunk_index, section_title, content, token_estimate
         FROM document_chunks
         WHERE project_id = ?
         ORDER BY document_id, chunk_index ASC`
      )
      .all(projectId) as unknown as DocumentChunkRecord[];

    if (chunks.length === 0) {
      return NextResponse.json(
        {
          error:
            "Dự án chưa có nội dung tài liệu nào được trích xuất thành công. Vui lòng upload tài liệu (PDF, DOCX, PPTX, TXT) trước khi tạo lộ trình.",
        },
        { status: 400 }
      );
    }

    const offDays = safeJsonParse<string[]>(project.off_days_json as string, []);
    const startDate =
      mode === "reschedule"
        ? [toISODate(new Date()), project.start_date as string].sort().at(-1)!
        : (project.start_date as string);
    const deadline = project.deadline as string;

    const availableDates = computeAvailableStudyDates(startDate, deadline, offDays);
    if (availableDates.length === 0) {
      return NextResponse.json(
        {
          error:
            "Không còn ngày học khả dụng nào trước deadline. Vui lòng cập nhật deadline hoặc bỏ bớt ngày nghỉ.",
        },
        { status: 400 }
      );
    }

    // Step 3: Document Analysis (reuse cached analysis if regenerating/rescheduling unless forced)
    let analysis = safeJsonParse<DocumentAnalysis | null>(
      project.analysis_json as string,
      null
    );

    if (!analysis || body.forceReanalyze) {
      await db.prepare(
        "UPDATE study_projects SET status = 'analyzing', updated_at = datetime('now') WHERE id = ?"
      ).run(projectId);

      analysis = await analyzeProjectDocuments(user.id, chunks, {
        subject: project.subject as string,
        knowledge_level: project.knowledge_level as string,
        hours_per_day: Number(project.hours_per_day),
      });

      await db.prepare(
        "UPDATE study_projects SET analysis_json = ?, updated_at = datetime('now') WHERE id = ?"
      ).run(JSON.stringify(analysis), projectId);
    }

    // Gather completed topics and weak topics if rescheduling
    let completedTopics: string[] = [];
    let weakTopics: string[] = [];

    if (mode === "reschedule") {
      const completedRows = await db
        .prepare(
          `SELECT d.topics_json FROM study_days d
           JOIN study_plans sp ON sp.id = d.plan_id AND sp.is_active = 1
           WHERE d.project_id = ? AND d.status = 'completed'`
        )
        .all(projectId) as Array<{ topics_json: string }>;
      completedTopics = completedRows.flatMap((r) =>
        safeJsonParse<string[]>(r.topics_json, [])
      );
    }

    const attemptRows = await db
      .prepare(
        `SELECT weak_topics_json FROM quiz_attempts
         WHERE project_id = ? AND user_id = ?
         ORDER BY completed_at DESC LIMIT 10`
      )
      .all(projectId, user.id) as Array<{ weak_topics_json: string }>;
    weakTopics = Array.from(
      new Set(
        attemptRows.flatMap((r) => safeJsonParse<string[]>(r.weak_topics_json, []))
      )
    );

    // Step 4: Generate Study Plan
    const generatedPlan = await generateStudyPlanFromAnalysis(
      user.id,
      analysis,
      {
        subject: project.subject as string,
        knowledge_level: project.knowledge_level as string,
        hours_per_day: Number(project.hours_per_day),
        deadline,
      },
      availableDates,
      {
        isReschedule: mode === "reschedule",
        completedTopics,
        weakTopics,
        customInstruction,
      }
    );

    // Validate chunk IDs so every study_day links to real chunk IDs
    const validChunkIds = new Set(chunks.map((c) => c.id));
    const fallbackChunkIds = chunks.slice(0, 3).map((c) => c.id);

    return await withTransaction(async () => {
      // Deactivate previous plans & increment version
      const prevVersionRow = await db
        .prepare(
          "SELECT COALESCE(MAX(version), 0) AS max_ver FROM study_plans WHERE project_id = ?"
        )
        .get(projectId) as { max_ver: number };
      const nextVersion = (prevVersionRow?.max_ver || 0) + 1;

      await db.prepare("UPDATE study_plans SET is_active = 0 WHERE project_id = ?").run(
        projectId
      );

      const planId = generateId();
      await db.prepare(
        `INSERT INTO study_plans (
          id, project_id, version, total_days, available_study_days,
          total_estimated_hours, feasibility_status, feasibility_note, summary, is_active
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
      ).run(
        planId,
        projectId,
        nextVersion,
        generatedPlan.days.length,
        availableDates.length,
        generatedPlan.total_estimated_hours || 0,
        generatedPlan.feasibility_status || "feasible",
        generatedPlan.feasibility_note || "",
        generatedPlan.summary || ""
      );

      const insertDay = db.prepare(
        `INSERT INTO study_days (
          id, plan_id, project_id, day_number, study_date, title, day_type,
          topics_json, objectives_json, estimated_hours, difficulty, priority,
          status, source_chunk_ids_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'not_started', ?)`
      );

      for (const day of generatedPlan.days) {
        const cleanedChunkIds = day.source_chunk_ids.filter((cid) =>
          validChunkIds.has(cid)
        );
        await insertDay.run(
          generateId(),
          planId,
          projectId,
          day.day_number,
          day.study_date,
          day.title,
          day.day_type,
          JSON.stringify(day.topics),
          JSON.stringify(day.objectives),
          day.estimated_hours,
          day.difficulty,
          day.priority,
          JSON.stringify(
            cleanedChunkIds.length > 0 ? cleanedChunkIds : fallbackChunkIds
          )
        );
      }

      const warningMessage =
        generatedPlan.feasibility_status === "insufficient" ||
        generatedPlan.feasibility_status === "tight"
          ? generatedPlan.feasibility_note
          : null;

      await db.prepare(
        `UPDATE study_projects
         SET status = 'active', warning_message = ?, updated_at = datetime('now')
         WHERE id = ?`
      ).run(warningMessage, projectId);

      await db.prepare(
        `INSERT INTO learning_progress (id, user_id, project_id, event_type, metadata_json)
         VALUES (?, ?, ?, 'plan_generated', ?)`
      ).run(
        generateId(),
        user.id,
        projectId,
        JSON.stringify({ planId, version: nextVersion, mode })
      );

      return NextResponse.json({
        planId,
        version: nextVersion,
        feasibility_status: generatedPlan.feasibility_status,
        feasibility_note: generatedPlan.feasibility_note,
        daysCount: generatedPlan.days.length,
      });
    });
  } catch (err) {
    console.error("Generate plan error:", err);
    await db.prepare(
      "UPDATE study_projects SET status = ?, updated_at = datetime('now') WHERE id = ?"
    ).run(project.status as string, projectId);

    if (err instanceof AIConfigError) {
      return NextResponse.json({ error: err.message, code: "NO_API_KEY" }, { status: 400 });
    }
    if (err instanceof AIRequestError) {
      return NextResponse.json({ error: err.message }, { status: 502 });
    }
    return NextResponse.json(
      { error: "Đã xảy ra lỗi khi AI phân tích tài liệu và tạo lộ trình" },
      { status: 500 }
    );
  }
}
