import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { getDaysRemaining, safeJsonParse, toISODate } from "@/lib/utils";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }

  const db = getDb();
  const todayStr = toISODate(new Date());

  const projects = await db
    .prepare(
      `SELECT p.*,
        (SELECT id FROM study_plans sp WHERE sp.project_id = p.id AND sp.is_active = 1 ORDER BY sp.version DESC LIMIT 1) AS active_plan_id
       FROM study_projects p
       WHERE p.user_id = ?
       ORDER BY p.deadline ASC`
    )
    .all(user.id) as Array<Record<string, unknown>>;

  let totalLessons = 0;
  let completedLessons = 0;
  let overdueLessons = 0;
  let totalPlannedHours = 0;

  const projectSummaries = await Promise.all(projects.map(async (p) => {
    const planId = p.active_plan_id as string | null;
    let total = 0;
    let completed = 0;
    let inProgress = 0;
    let overdue = 0;
    let hours = 0;

    if (planId) {
      const days = await db
        .prepare(
          "SELECT status, study_date, estimated_hours FROM study_days WHERE plan_id = ?"
        )
        .all(planId) as Array<{
        status: string;
        study_date: string;
        estimated_hours: number;
      }>;

      total = days.length;
      for (const d of days) {
        hours += Number(d.estimated_hours) || 0;
        if (d.status === "completed") completed++;
        else {
          if (d.status === "in_progress") inProgress++;
          if (d.study_date < todayStr) overdue++;
        }
      }
    }

    totalLessons += total;
    completedLessons += completed;
    overdueLessons += overdue;
    totalPlannedHours += hours;

    const daysRemaining = getDaysRemaining(p.deadline as string);
    return {
      id: p.id,
      title: p.title,
      subject: p.subject,
      deadline: p.deadline,
      daysRemaining,
      status: p.status,
      warning_message: p.warning_message,
      totalDays: total,
      completedDays: completed,
      inProgressDays: inProgress,
      overdueDays: overdue,
      progressPercent: total > 0 ? Math.round((completed / total) * 100) : 0,
      totalHours: Number(hours.toFixed(1)),
    };
  }));

  // Quiz attempts & average score
  const attempts = await db
    .prepare(
      `SELECT a.id, a.score, a.weak_topics_json, a.completed_at, q.title AS quiz_title, p.title AS project_title
       FROM quiz_attempts a
       JOIN quizzes q ON q.id = a.quiz_id
       JOIN study_projects p ON p.id = a.project_id
       WHERE a.user_id = ?
       ORDER BY a.completed_at ASC`
    )
    .all(user.id) as Array<{
    id: string;
    score: number;
    weak_topics_json: string;
    completed_at: string;
    quiz_title: string;
    project_title: string;
  }>;

  const avgQuizScore =
    attempts.length > 0
      ? Math.round(
          attempts.reduce((acc, a) => acc + Number(a.score), 0) / attempts.length
        )
      : null;

  // Aggregate weak topics across all quiz attempts
  const weakMap = new Map<string, number>();
  for (const a of attempts) {
    const topics = safeJsonParse<string[]>(a.weak_topics_json, []);
    for (const t of topics) {
      weakMap.set(t, (weakMap.get(t) || 0) + 1);
    }
  }
  const weakTopics = Array.from(weakMap.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([topic, count]) => ({ topic, count }));

  // Today's & upcoming study tasks
  const upcomingDays = await db
    .prepare(
      `SELECT d.id, d.project_id, d.day_number, d.study_date, d.title, d.day_type,
              d.estimated_hours, d.difficulty, d.status, p.title AS project_title, p.subject
       FROM study_days d
       JOIN study_plans sp ON sp.id = d.plan_id AND sp.is_active = 1
       JOIN study_projects p ON p.id = d.project_id
       WHERE p.user_id = ? AND d.status != 'completed'
       ORDER BY d.study_date ASC
       LIMIT 8`
    )
    .all(user.id);

  // Recent learning history
  const recentHistory = await db
    .prepare(
      `SELECT lp.id, lp.event_type, lp.minutes_spent, lp.recorded_at, lp.metadata_json,
              p.title AS project_title
       FROM learning_progress lp
       JOIN study_projects p ON p.id = lp.project_id
       WHERE lp.user_id = ?
       ORDER BY lp.recorded_at DESC
       LIMIT 15`
    )
    .all(user.id);

  const overallCompletion =
    totalLessons > 0 ? Math.round((completedLessons / totalLessons) * 100) : 0;

  return NextResponse.json({
    overview: {
      totalProjects: projects.length,
      totalLessons,
      completedLessons,
      remainingLessons: totalLessons - completedLessons,
      overdueLessons,
      overallCompletion,
      totalPlannedHours: Number(totalPlannedHours.toFixed(1)),
      avgQuizScore,
      totalQuizAttempts: attempts.length,
    },
    projectSummaries,
    weakTopics,
    quizTrend: attempts.slice(-12).map((a, idx) => ({
      index: idx + 1,
      name: a.quiz_title.slice(0, 22),
      score: Math.round(Number(a.score)),
      date: a.completed_at.slice(0, 10),
    })),
    upcomingDays,
    recentHistory,
  });
}
