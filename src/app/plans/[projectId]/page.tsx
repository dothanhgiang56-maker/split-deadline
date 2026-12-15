"use client";

import { apiFetch } from "@/lib/api";
import { lessonHref, quizHref } from "@/lib/routes";
import { useRouteId } from "@/lib/use-route-id";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Calendar,
  Clock,
  BookOpen,
  AlertTriangle,
  RefreshCw,
  CheckCircle2,
  Circle,
  PlayCircle,
  ClipboardCheck,
  Edit3,
  Loader2,
  Sparkles,
  FileText,
  X,
} from "lucide-react";
import { AppShell } from "@/components/app-shell";
import {
  Badge,
  Button,
  Card,
  Input,
  ProgressBar,
  Select,
} from "@/components/ui/primitives";
import { formatDateVN, getDaysRemaining, toISODate } from "@/lib/utils";

interface StudyDay {
  id: string;
  day_number: number;
  study_date: string;
  title: string;
  day_type: "learning" | "review" | "exam" | "final_review";
  topics: string[];
  objectives: string[];
  estimated_hours: number;
  difficulty: "basic" | "intermediate" | "advanced";
  priority: "high" | "medium" | "low";
  status: "not_started" | "in_progress" | "completed";
  notes: string;
  lesson_id: string | null;
}

interface ProjectPayload {
  project: {
    id: string;
    title: string;
    subject: string;
    start_date: string;
    deadline: string;
    hours_per_day: number;
    knowledge_level: string;
    warning_message: string | null;
    analysis: {
      overview?: string;
      chapters?: Array<{ name: string; difficulty: string }>;
      core_priorities?: string[];
    } | null;
  };
  documents: Array<{
    id: string;
    original_name: string;
    word_count: number;
    chunk_count: number;
  }>;
  activePlan: {
    id: string;
    version: number;
    total_days: number;
    available_study_days: number;
    total_estimated_hours: number;
    feasibility_status: string;
    feasibility_note: string;
    summary: string;
  } | null;
  studyDays: StudyDay[];
  quizzes: Array<{
    id: string;
    title: string;
    quiz_type: string;
    total_questions: number;
    best_score: number | null;
  }>;
}

const DAY_TYPE_LABEL: Record<string, { label: string; variant: "indigo" | "amber" | "rose" | "emerald" }> = {
  learning: { label: "Học mới", variant: "indigo" },
  review: { label: "Ôn tập", variant: "amber" },
  exam: { label: "Kiểm tra tổng hợp", variant: "rose" },
  final_review: { label: "Tổng ôn", variant: "emerald" },
};

const DIFF_LABEL: Record<string, { label: string; variant: "emerald" | "amber" | "rose" }> = {
  basic: { label: "Cơ bản", variant: "emerald" },
  intermediate: { label: "Trung bình", variant: "amber" },
  advanced: { label: "Nâng cao", variant: "rose" },
};

export default function StudyPlanDetailPage() {
  const router = useRouter();
  const projectId = useRouteId("projectId");

  const [data, setData] = useState<ProjectPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [editingDay, setEditingDay] = useState<StudyDay | null>(null);

  const loadData = useCallback(async () => {
    try {
      const res = await apiFetch(`/api/projects/${projectId}`, {
        cache: "no-store",
      });
      if (res.ok) {
        setData(await res.json());
      } else {
        setError("Không tìm thấy dự án học tập này");
      }
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleStatusChange = async (dayId: string, status: StudyDay["status"]) => {
    await apiFetch(`/api/study-days/${dayId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    setData((prev) =>
      prev
        ? {
            ...prev,
            studyDays: prev.studyDays.map((d) =>
              d.id === dayId ? { ...d, status } : d
            ),
          }
        : prev
    );
  };

  const handleRegenerate = async (mode: "regenerate" | "reschedule") => {
    setError("");
    setActionLoading(mode);
    try {
      const res = await apiFetch(`/api/projects/${projectId}/generate-plan`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Không thể tạo lại lộ trình");
        return;
      }
      await loadData();
    } finally {
      setActionLoading(null);
    }
  };

  const handleCreateComprehensiveQuiz = async () => {
    setError("");
    setActionLoading("exam");
    try {
      const res = await apiFetch("/api/quizzes/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId,
          quizType: "comprehensive",
          questionCount: 10,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Không thể tạo bài kiểm tra tổng hợp");
        return;
      }
      router.push(quizHref(json.quizId));
    } finally {
      setActionLoading(null);
    }
  };

  const handleSaveEditDay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDay) return;
    await apiFetch(`/api/study-days/${editingDay.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: editingDay.title,
        study_date: editingDay.study_date,
        estimated_hours: Number(editingDay.estimated_hours),
        difficulty: editingDay.difficulty,
        notes: editingDay.notes,
      }),
    });
    setEditingDay(null);
    await loadData();
  };

  if (loading) {
    return (
      <AppShell title="Đang tải lộ trình...">
        <div className="flex h-64 items-center justify-center">
          <Loader2 className="h-7 w-7 animate-spin text-indigo-600" />
        </div>
      </AppShell>
    );
  }

  if (!data) {
    return (
      <AppShell title="Không tìm thấy dự án">
        <Card className="p-8 text-center">
          <p className="text-sm text-slate-600">{error}</p>
          <Link href="/plans" className="mt-4 inline-block">
            <Button>Quay lại danh sách</Button>
          </Link>
        </Card>
      </AppShell>
    );
  }

  const { project, documents, activePlan, studyDays, quizzes } = data;
  const daysRemaining = getDaysRemaining(project.deadline);
  const completedCount = studyDays.filter((d) => d.status === "completed").length;
  const progressPercent =
    studyDays.length > 0
      ? Math.round((completedCount / studyDays.length) * 100)
      : 0;
  const todayStr = toISODate(new Date());
  const overdueDays = studyDays.filter(
    (d) => d.status !== "completed" && d.study_date < todayStr
  );
  const totalEstimatedHours = studyDays.reduce(
    (acc, d) => acc + Number(d.estimated_hours || 0),
    0
  );

  return (
    <AppShell
      title={project.title}
      subtitle={`${project.subject} • Trình độ ${project.knowledge_level} • ${documents.length} tài liệu`}
      action={
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => handleRegenerate("regenerate")}
            disabled={Boolean(actionLoading)}
          >
            {actionLoading === "regenerate" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" />
            )}
            Tạo lại lộ trình
          </Button>
          <Button
            size="sm"
            onClick={handleCreateComprehensiveQuiz}
            disabled={Boolean(actionLoading)}
          >
            {actionLoading === "exam" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <ClipboardCheck className="h-3.5 w-3.5" />
            )}
            Thi tổng hợp
          </Button>
        </div>
      }
    >
      {error && (
        <div className="mb-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Top KPI Summary */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-4">
          <p className="text-xs text-slate-500">Deadline</p>
          <p className="mt-1 text-lg font-bold">{formatDateVN(project.deadline)}</p>
          <p
            className={`mt-1 text-xs font-medium ${
              daysRemaining <= 3 ? "text-rose-600" : "text-indigo-600 dark:text-indigo-400"
            }`}
          >
            {daysRemaining >= 0
              ? `Còn ${daysRemaining} ngày`
              : `Đã quá hạn ${Math.abs(daysRemaining)} ngày`}
          </p>
        </Card>

        <Card className="p-4">
          <p className="text-xs text-slate-500">Tổng số chương / bài học</p>
          <p className="mt-1 text-lg font-bold">
            {project.analysis?.chapters?.length || documents.length} chương •{" "}
            {studyDays.length} buổi
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Phiên bản lộ trình v{activePlan?.version || 1}
          </p>
        </Card>

        <Card className="p-4">
          <p className="text-xs text-slate-500">Tiến độ hoàn thành</p>
          <p className="mt-1 text-lg font-bold">{progressPercent}%</p>
          <div className="mt-2">
            <ProgressBar value={progressPercent} />
          </div>
        </Card>

        <Card className="p-4">
          <p className="text-xs text-slate-500">Thời gian học dự kiến</p>
          <p className="mt-1 text-lg font-bold">
            {totalEstimatedHours.toFixed(1)} giờ
          </p>
          <p className="mt-1 text-xs text-slate-500">
            ~{project.hours_per_day} giờ/ngày • {completedCount}/{studyDays.length} đã xong
          </p>
        </Card>
      </div>

      {/* Feasibility Warning Banner */}
      {activePlan?.feasibility_note && (
        <Card
          className={`mt-5 border p-4 ${
            activePlan.feasibility_status === "insufficient" ||
            activePlan.feasibility_status === "tight"
              ? "border-amber-300 bg-amber-50/70 dark:border-amber-800 dark:bg-amber-950/30"
              : "border-indigo-200 bg-indigo-50/50 dark:border-indigo-900 dark:bg-indigo-950/30"
          }`}
        >
          <div className="flex items-start gap-3">
            {activePlan.feasibility_status === "insufficient" ||
            activePlan.feasibility_status === "tight" ? (
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
            ) : (
              <Sparkles className="mt-0.5 h-5 w-5 shrink-0 text-indigo-600" />
            )}
            <div className="text-sm">
              <p className="font-semibold">
                {activePlan.feasibility_status === "insufficient"
                  ? "Cảnh báo: Deadline rất gấp so với lượng kiến thức!"
                  : activePlan.feasibility_status === "tight"
                  ? "Lưu ý: Thời gian học hơi sát – AI đã ưu tiên kiến thức trọng tâm"
                  : "Nhận xét chiến lược từ AI"}
              </p>
              <p className="mt-1 text-slate-700 dark:text-slate-300">
                {activePlan.feasibility_note}
              </p>
            </div>
          </div>
        </Card>
      )}

      {/* Overdue / Behind-schedule Reschedule Suggestion */}
      {overdueDays.length > 0 && (
        <Card className="mt-4 border-rose-200 bg-rose-50/70 p-4 dark:border-rose-900 dark:bg-rose-950/30">
          <div className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center">
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
              <div className="text-sm">
                <p className="font-semibold text-rose-800 dark:text-rose-300">
                  Bạn đang có {overdueDays.length} buổi học chưa hoàn thành theo lịch
                </p>
                <p className="text-xs text-rose-700/80 dark:text-rose-300/80">
                  AI có thể tự động phân bổ lại các bài chưa học vào những ngày còn lại trước deadline.
                </p>
              </div>
            </div>
            <Button
              size="sm"
              variant="danger"
              onClick={() => handleRegenerate("reschedule")}
              disabled={Boolean(actionLoading)}
            >
              {actionLoading === "reschedule" ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
              Điều chỉnh lại lộ trình
            </Button>
          </div>
        </Card>
      )}

      {/* Study Days Cards */}
      <div className="mt-6">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-base font-bold">Lộ trình học theo từng ngày</h2>
          <span className="text-xs text-slate-500">
            Nhấn vào từng thẻ ngày học để mở bài giảng chi tiết & làm Quiz
          </span>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          {studyDays.map((day) => {
            const typeMeta = DAY_TYPE_LABEL[day.day_type] || DAY_TYPE_LABEL.learning;
            const diffMeta = DIFF_LABEL[day.difficulty] || DIFF_LABEL.intermediate;
            const isOverdue = day.status !== "completed" && day.study_date < todayStr;

            return (
              <Card
                key={day.id}
                className={`flex flex-col justify-between p-5 transition hover:border-indigo-300 dark:hover:border-indigo-700 ${
                  day.status === "completed"
                    ? "border-emerald-200/80 bg-emerald-50/20 dark:border-emerald-900/50"
                    : ""
                }`}
              >
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="inline-flex h-7 items-center rounded-lg bg-slate-900 px-2.5 text-xs font-bold text-white dark:bg-indigo-600">
                        Ngày {day.day_number}
                      </span>
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 dark:text-slate-300">
                        <Calendar className="h-3.5 w-3.5" />
                        {formatDateVN(day.study_date)}
                      </span>
                      {isOverdue && <Badge variant="rose">Trễ lịch</Badge>}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Badge variant={typeMeta.variant}>{typeMeta.label}</Badge>
                      <Badge variant={diffMeta.variant}>{diffMeta.label}</Badge>
                    </div>
                  </div>

                  <h3 className="mt-3 text-base font-bold leading-snug">
                    {day.title}
                  </h3>

                  {day.topics.length > 0 && (
                    <div className="mt-2.5">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                        Nội dung cần học
                      </p>
                      <ul className="mt-1 space-y-1 text-xs text-slate-600 dark:text-slate-300">
                        {day.topics.map((t, i) => (
                          <li key={i} className="flex items-start gap-1.5">
                            <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-indigo-500" />
                            <span>{t}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {day.objectives.length > 0 && (
                    <div className="mt-3">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                        Mục tiêu
                      </p>
                      <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                        {day.objectives.join(" • ")}
                      </p>
                    </div>
                  )}
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t pt-3.5">
                  <div className="flex items-center gap-2 text-xs text-slate-500">
                    <Clock className="h-3.5 w-3.5" />
                    <span>{day.estimated_hours} giờ</span>
                    <button
                      onClick={() => setEditingDay(day)}
                      className="ml-1 inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <Edit3 className="h-3 w-3" />
                      Sửa
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    <select
                      value={day.status}
                      onChange={(e) =>
                        handleStatusChange(
                          day.id,
                          e.target.value as StudyDay["status"]
                        )
                      }
                      className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs font-medium dark:border-slate-700 dark:bg-slate-900"
                    >
                      <option value="not_started">Chưa học</option>
                      <option value="in_progress">Đang học</option>
                      <option value="completed">Đã hoàn thành</option>
                    </select>

                    <Link href={lessonHref(day.id)}>
                      <Button size="sm">
                        <BookOpen className="h-3.5 w-3.5" />
                        Mở bài học
                      </Button>
                    </Link>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      </div>

      {/* Documents & Comprehensive Quizzes Footer */}
      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        <Card className="p-5">
          <h3 className="mb-3 flex items-center gap-2 text-sm font-bold">
            <FileText className="h-4 w-4 text-indigo-500" />
            Tài liệu gốc đã phân tích ({documents.length})
          </h3>
          <div className="space-y-2">
            {documents.map((doc) => (
              <div
                key={doc.id}
                className="flex items-center justify-between rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs dark:bg-slate-800/60"
              >
                <span className="truncate font-medium">{doc.original_name}</span>
                <span className="shrink-0 text-slate-500">
                  {doc.word_count.toLocaleString()} từ • {doc.chunk_count} chunk
                </span>
              </div>
            ))}
          </div>
        </Card>

        <Card className="p-5">
          <h3 className="mb-3 flex items-center gap-2 text-sm font-bold">
            <ClipboardCheck className="h-4 w-4 text-emerald-500" />
            Các bài kiểm tra của dự án ({quizzes.length})
          </h3>
          {quizzes.length === 0 ? (
            <p className="text-xs text-slate-500">
              Chưa có bài kiểm tra nào. Hãy mở một bài học để tạo quiz hoặc nhấn &ldquo;Thi tổng hợp&rdquo; ở góc trên.
            </p>
          ) : (
            <div className="space-y-2">
              {quizzes.map((q) => (
                <Link
                  key={q.id}
                  href={quizHref(q.id)}
                  className="flex items-center justify-between rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs transition hover:bg-indigo-50 dark:bg-slate-800/60 dark:hover:bg-indigo-950/40"
                >
                  <span className="truncate font-medium">{q.title}</span>
                  <div className="flex shrink-0 items-center gap-2">
                    <Badge variant="slate">{q.total_questions} câu</Badge>
                    {q.best_score !== null && (
                      <Badge variant={q.best_score >= 70 ? "emerald" : "amber"}>
                        Cao nhất: {Math.round(q.best_score)}/100
                      </Badge>
                    )}
                  </div>
                </Link>
              ))}
            </div>
          )}
        </Card>
      </div>

      {/* Edit Study Day Modal */}
      {editingDay && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs">
          <Card className="w-full max-w-md p-6">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-bold">
                Chỉnh sửa Ngày {editingDay.day_number}
              </h3>
              <button
                onClick={() => setEditingDay(null)}
                className="rounded-lg p-1 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSaveEditDay} className="space-y-3.5">
              <div>
                <label className="mb-1 block text-xs font-medium">Tiêu đề buổi học</label>
                <Input
                  value={editingDay.title}
                  onChange={(e) =>
                    setEditingDay({ ...editingDay, title: e.target.value })
                  }
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium">Ngày học</label>
                  <Input
                    type="date"
                    value={editingDay.study_date}
                    onChange={(e) =>
                      setEditingDay({ ...editingDay, study_date: e.target.value })
                    }
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Giờ dự kiến</label>
                  <Input
                    type="number"
                    step="0.5"
                    min="0.5"
                    value={editingDay.estimated_hours}
                    onChange={(e) =>
                      setEditingDay({
                        ...editingDay,
                        estimated_hours: Number(e.target.value),
                      })
                    }
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Độ khó</label>
                <Select
                  value={editingDay.difficulty}
                  onChange={(e) =>
                    setEditingDay({
                      ...editingDay,
                      difficulty: e.target.value as StudyDay["difficulty"],
                    })
                  }
                >
                  <option value="basic">Cơ bản</option>
                  <option value="intermediate">Trung bình</option>
                  <option value="advanced">Nâng cao</option>
                </Select>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setEditingDay(null)}
                >
                  Hủy
                </Button>
                <Button type="submit">Lưu thay đổi</Button>
              </div>
            </form>
          </Card>
        </div>
      )}
    </AppShell>
  );
}
