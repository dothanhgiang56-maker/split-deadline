"use client";

import { apiFetch } from "@/lib/api";
import { projectHref, lessonHref } from "@/lib/routes";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  Clock,
  Award,
  AlertTriangle,
  Plus,
  ArrowRight,
  BookOpen,
  Calendar,
  Sparkles,
} from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { Badge, Button, Card, ProgressBar } from "@/components/ui/primitives";
import { formatDateVN } from "@/lib/utils";

interface AnalyticsData {
  overview: {
    totalProjects: number;
    totalLessons: number;
    completedLessons: number;
    remainingLessons: number;
    overdueLessons: number;
    overallCompletion: number;
    totalPlannedHours: number;
    avgQuizScore: number | null;
    totalQuizAttempts: number;
  };
  projectSummaries: Array<{
    id: string;
    title: string;
    subject: string;
    deadline: string;
    daysRemaining: number;
    totalDays: number;
    completedDays: number;
    overdueDays: number;
    progressPercent: number;
    totalHours: number;
  }>;
  weakTopics: Array<{ topic: string; count: number }>;
  upcomingDays: Array<{
    id: string;
    project_id: string;
    day_number: number;
    study_date: string;
    title: string;
    estimated_hours: number;
    difficulty: string;
    status: string;
    project_title: string;
  }>;
}

export default function DashboardPage() {
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch("/api/analytics", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => setData(json))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <AppShell title="Dashboard">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <Card key={i} className="h-28 animate-pulse bg-slate-100 dark:bg-slate-800" />
          ))}
        </div>
      </AppShell>
    );
  }

  const ov = data?.overview;
  const projects = data?.projectSummaries || [];
  const upcoming = data?.upcomingDays || [];
  const weakTopics = data?.weakTopics || [];
  const urgentProjects = projects.filter(
    (p) => p.daysRemaining >= 0 && p.daysRemaining <= 3 && p.progressPercent < 100
  );

  return (
    <AppShell
      title="Dashboard Học Tập"
      subtitle="Tổng quan tiến độ, deadline sắp tới và bài học cần ưu tiên hôm nay"
      action={
        <Link href="/upload">
          <Button size="sm">
            <Plus className="h-4 w-4" />
            Tạo lộ trình mới
          </Button>
        </Link>
      }
    >
      {/* Deadline Reminder Banner */}
      {urgentProjects.length > 0 && (
        <Card className="mb-6 border-amber-300 bg-amber-50/80 p-4 dark:border-amber-800 dark:bg-amber-950/30">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
            <div className="text-sm">
              <p className="font-bold text-amber-900 dark:text-amber-200">
                Nhắc nhở sắp đến Deadline!
              </p>
              <p className="mt-0.5 text-xs text-amber-800 dark:text-amber-300">
                {urgentProjects
                  .map(
                    (p) =>
                      `${p.title} (còn ${p.daysRemaining} ngày – ${p.progressPercent}% hoàn thành)`
                  )
                  .join(" • ")}
              </p>
            </div>
          </div>
        </Card>
      )}

      {/* KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-5">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Tiến độ tổng thể</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-500" />
          </div>
          <p className="mt-2 text-2xl font-extrabold">
            {ov?.overallCompletion ?? 0}%
          </p>
          <div className="mt-2.5">
            <ProgressBar value={ov?.overallCompletion ?? 0} />
          </div>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Bài học đã hoàn thành</span>
            <BookOpen className="h-4 w-4 text-indigo-500" />
          </div>
          <p className="mt-2 text-2xl font-extrabold">
            {ov?.completedLessons ?? 0}
            <span className="text-sm font-medium text-slate-400">
              /{ov?.totalLessons ?? 0}
            </span>
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Còn lại {ov?.remainingLessons ?? 0} buổi học
          </p>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Điểm Quiz trung bình</span>
            <Award className="h-4 w-4 text-amber-500" />
          </div>
          <p className="mt-2 text-2xl font-extrabold">
            {ov?.avgQuizScore !== null && ov?.avgQuizScore !== undefined
              ? `${ov.avgQuizScore}/100`
              : "—"}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {ov?.totalQuizAttempts ?? 0} lượt làm bài kiểm tra
          </p>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Buổi trễ lịch</span>
            <Clock className="h-4 w-4 text-rose-500" />
          </div>
          <p
            className={`mt-2 text-2xl font-extrabold ${
              (ov?.overdueLessons ?? 0) > 0 ? "text-rose-600" : ""
            }`}
          >
            {ov?.overdueLessons ?? 0}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Tổng {ov?.totalPlannedHours ?? 0} giờ kế hoạch
          </p>
        </Card>
      </div>

      {/* Empty State */}
      {projects.length === 0 ? (
        <Card className="mt-6 flex flex-col items-center justify-center p-12 text-center">
          <Sparkles className="mb-3 h-10 w-10 text-indigo-600" />
          <h2 className="text-lg font-bold">
            Chào mừng đến với AI Study Planner!
          </h2>
          <p className="mt-1 max-w-md text-sm text-slate-500">
            Upload tài liệu môn học (PDF, DOCX, PPTX, TXT) và nhập deadline — hệ thống sẽ phân tích nội dung thật và xây dựng lộ trình học tối ưu cho bạn.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            <Link href="/upload">
              <Button size="lg">
                <Plus className="h-4 w-4" />
                Tạo lộ trình đầu tiên
              </Button>
            </Link>
            <Link href="/settings">
              <Button size="lg" variant="outline">
                Cấu hình Gemini API Key
              </Button>
            </Link>
          </div>
        </Card>
      ) : (
        <div className="mt-6 grid gap-6 lg:grid-cols-12">
          {/* Upcoming Study Sessions */}
          <div className="space-y-4 lg:col-span-7">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold">Bài học sắp tới cần thực hiện</h2>
              <Link
                href="/plans"
                className="text-xs font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
              >
                Xem tất cả lộ trình →
              </Link>
            </div>

            {upcoming.length === 0 ? (
              <Card className="p-6 text-center text-sm text-slate-500">
                Tuyệt vời! Bạn đã hoàn thành tất cả các buổi học hiện tại.
              </Card>
            ) : (
              <div className="space-y-3">
                {upcoming.map((day) => (
                  <Card
                    key={day.id}
                    className="flex flex-col justify-between gap-3 p-4 sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <Badge variant="indigo">{day.project_title}</Badge>
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="h-3.5 w-3.5" />
                          {formatDateVN(day.study_date)}
                        </span>
                        <span>• {day.estimated_hours}h</span>
                      </div>
                      <p className="mt-1.5 truncate text-sm font-bold">
                        Ngày {day.day_number}: {day.title}
                      </p>
                    </div>
                    <Link href={lessonHref(day.id)} className="shrink-0">
                      <Button size="sm">
                        Học ngay
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Button>
                    </Link>
                  </Card>
                ))}
              </div>
            )}
          </div>

          {/* Right: Active Projects & Weak Topics */}
          <div className="space-y-6 lg:col-span-5">
            <Card className="p-5">
              <h2 className="mb-4 text-base font-bold">Các dự án học tập</h2>
              <div className="space-y-4">
                {projects.map((p) => (
                  <Link
                    key={p.id}
                    href={projectHref(p.id)}
                    className="block rounded-xl border border-slate-200/70 p-3.5 transition hover:border-indigo-300 dark:border-slate-800 dark:hover:border-indigo-700"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-bold">{p.title}</span>
                      <Badge
                        variant={
                          p.daysRemaining <= 2
                            ? "rose"
                            : p.daysRemaining <= 5
                            ? "amber"
                            : "slate"
                        }
                      >
                        {p.daysRemaining >= 0
                          ? `Còn ${p.daysRemaining} ngày`
                          : "Quá hạn"}
                      </Badge>
                    </div>
                    <div className="mt-2 flex items-center justify-between text-xs text-slate-500">
                      <span>
                        {p.completedDays}/{p.totalDays} buổi
                      </span>
                      <span className="font-semibold">{p.progressPercent}%</span>
                    </div>
                    <div className="mt-1.5">
                      <ProgressBar value={p.progressPercent} />
                    </div>
                  </Link>
                ))}
              </div>
            </Card>

            <Card className="p-5">
              <h2 className="mb-2 text-base font-bold">
                Chủ đề cần ôn tập thêm (Điểm yếu)
              </h2>
              <p className="mb-3 text-xs text-slate-500">
                Tổng hợp tự động từ các câu hỏi bạn trả lời sai trong bài kiểm tra.
              </p>
              {weakTopics.length === 0 ? (
                <p className="text-xs text-slate-500">
                  Chưa ghi nhận chủ đề yếu nào. Hãy làm bài kiểm tra sau mỗi bài học để hệ thống phân tích!
                </p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {weakTopics.map((w) => (
                    <Badge key={w.topic} variant="amber">
                      {w.topic} ({w.count} lần sai)
                    </Badge>
                  ))}
                </div>
              )}
            </Card>
          </div>
        </div>
      )}
    </AppShell>
  );
}
