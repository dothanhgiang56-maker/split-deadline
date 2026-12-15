import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { generateId } from "@/lib/crypto";
import { computeAvailableStudyDates, safeJsonParse } from "@/lib/utils";

import { projectSchema } from "@/lib/project-validation";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }

  const db = getDb();
  const projects = await db
    .prepare(
      `SELECT p.*,
        (SELECT COUNT(*) FROM documents d WHERE d.project_id = p.id) AS document_count,
        (SELECT COALESCE(SUM(word_count), 0) FROM documents d WHERE d.project_id = p.id) AS total_words,
        (SELECT id FROM study_plans sp WHERE sp.project_id = p.id AND sp.is_active = 1 ORDER BY sp.version DESC LIMIT 1) AS active_plan_id
       FROM study_projects p
       WHERE p.user_id = ?
       ORDER BY p.created_at DESC`
    )
    .all(user.id) as Array<Record<string, unknown>>;

  const enriched = await Promise.all(projects.map(async (p) => {
    const planId = p.active_plan_id as string | null;
    let totalDays = 0;
    let completedDays = 0;
    if (planId) {
      const counts = await db
        .prepare(
          `SELECT
            COUNT(*) AS total,
            SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) AS completed
           FROM study_days WHERE plan_id = ?`
        )
        .get(planId) as { total: number; completed: number };
      totalDays = counts?.total || 0;
      completedDays = counts?.completed || 0;
    }

    const offDays = safeJsonParse<string[]>(p.off_days_json as string, []);
    const availableDates = computeAvailableStudyDates(
      p.start_date as string,
      p.deadline as string,
      offDays
    );

    return {
      ...p,
      off_days: offDays,
      available_study_days: availableDates.length,
      total_study_days: totalDays,
      completed_study_days: completedDays,
      progress_percent: totalDays > 0 ? Math.round((completedDays / totalDays) * 100) : 0,
    };
  }));

  return NextResponse.json({ projects: enriched });
}

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }

  try {
    const body = await request.json().catch(() => null);
    const parsed = projectSchema.safeParse({
      ...body,
      hours_per_day: Number(body?.hours_per_day),
    });

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Dữ liệu dự án không hợp lệ" },
        { status: 400 }
      );
    }

    const data = parsed.data;
    const availableDates = computeAvailableStudyDates(
      data.start_date,
      data.deadline,
      data.off_days
    );

    if (availableDates.length === 0) {
      return NextResponse.json(
        {
          error:
            "Không có ngày học khả dụng nào giữa ngày bắt đầu và deadline (hoặc tất cả đã bị đánh dấu là ngày nghỉ).",
        },
        { status: 400 }
      );
    }

    const db = getDb();
    const id = generateId();

    await db.prepare(
      `INSERT INTO study_projects (
        id, user_id, title, subject, description,
        start_date, deadline, hours_per_day, knowledge_level, off_days_json, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft')`
    ).run(
      id,
      user.id,
      data.title,
      data.subject,
      data.description,
      data.start_date,
      data.deadline,
      data.hours_per_day,
      data.knowledge_level,
      JSON.stringify(data.off_days)
    );

    return NextResponse.json({
      project: {
        id,
        ...data,
        available_study_days: availableDates.length,
      },
    });
  } catch (err) {
    console.error("Create project error:", err);
    return NextResponse.json(
      { error: "Lỗi máy chủ khi tạo dự án học tập" },
      { status: 500 }
    );
  }
}
