"use client";

import { apiFetch } from "@/lib/api";
import { projectHref, quizHref } from "@/lib/routes";
import { useRouteId } from "@/lib/use-route-id";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  CheckCircle2,
  Bookmark,
  Sparkles,
  ClipboardCheck,
  Send,
  Loader2,
  RefreshCw,
  BookOpen,
  Lightbulb,
  Info,
  MessageSquare,
} from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { Badge, Button, Card, Input } from "@/components/ui/primitives";
import { formatDateVN } from "@/lib/utils";

interface LessonData {
  id: string;
  study_day_id: string;
  project_id: string;
  title: string;
  objectives: string[];
  key_points: string[];
  detailed_sections: Array<{
    heading: string;
    content: string;
    source_basis: string;
  }>;
  key_concepts: Array<{ term: string; definition: string }>;
  examples: Array<{ title: string; description: string }>;
  takeaways: string[];
  summary: string;
  external_notes: Array<{ topic: string; explanation: string }>;
  bookmarks: string[];
}

interface LessonResponse {
  studyDay: {
    id: string;
    project_id: string;
    project_title: string;
    subject: string;
    day_number: number;
    study_date: string;
    title: string;
    difficulty: string;
    estimated_hours: number;
    status: "not_started" | "in_progress" | "completed";
  };
  lesson: LessonData;
  quizzes: Array<{
    id: string;
    title: string;
    total_questions: number;
    best_score: number | null;
  }>;
}

export default function LessonPage() {
  const router = useRouter();
  const dayId = useRouteId("dayId");

  const [data, setData] = useState<LessonResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [regenerating, setRegenerating] = useState(false);
  const [creatingQuiz, setCreatingQuiz] = useState(false);
  const [quizCount, setQuizCount] = useState(6);
  const [error, setError] = useState("");

  // AI Q&A state
  const [question, setQuestion] = useState("");
  const [asking, setAsking] = useState(false);
  const [qaHistory, setQaHistory] = useState<Array<{ q: string; a: string }>>([]);

  const loadLesson = useCallback(
    async (regenerate = false) => {
      setError("");
      if (regenerate) setRegenerating(true);
      else setLoading(true);

      try {
        const res = await apiFetch(
          `/api/study-days/${dayId}/lesson${regenerate ? "?regenerate=true" : ""}`,
          { cache: "no-store" }
        );
        const json = await res.json();
        if (!res.ok) {
          setError(json.error || "Không thể tải nội dung bài học");
          return;
        }
        setData(json);
      } catch {
        setError("Lỗi kết nối khi tải bài học");
      } finally {
        setLoading(false);
        setRegenerating(false);
      }
    },
    [dayId]
  );

  useEffect(() => {
    loadLesson(false);
  }, [loadLesson]);

  const toggleBookmark = async (item: string) => {
    if (!data) return;
    const current = data.lesson.bookmarks || [];
    const next = current.includes(item)
      ? current.filter((x) => x !== item)
      : [...current, item];

    setData({
      ...data,
      lesson: { ...data.lesson, bookmarks: next },
    });

    await apiFetch(`/api/study-days/${dayId}/lesson`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ bookmarks: next }),
    });
  };

  const toggleCompleted = async () => {
    if (!data) return;
    const nextStatus =
      data.studyDay.status === "completed" ? "in_progress" : "completed";
    await apiFetch(`/api/study-days/${dayId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: nextStatus }),
    });
    setData({
      ...data,
      studyDay: { ...data.studyDay, status: nextStatus },
    });
  };

  const handleGenerateQuiz = async () => {
    if (!data) return;
    setCreatingQuiz(true);
    setError("");
    try {
      const res = await apiFetch("/api/quizzes/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lessonId: data.lesson.id,
          quizType: "lesson",
          questionCount: quizCount,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Không thể tạo bài kiểm tra");
        return;
      }
      router.push(quizHref(json.quizId));
    } finally {
      setCreatingQuiz(false);
    }
  };

  const handleAskAI = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!question.trim() || asking) return;
    const q = question.trim();
    setQuestion("");
    setAsking(true);
    try {
      const res = await apiFetch(`/api/study-days/${dayId}/ask`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: q }),
      });
      const json = await res.json();
      setQaHistory((prev) => [
        ...prev,
        {
          q,
          a: res.ok
            ? json.answer
            : json.error || "Không thể trả lời câu hỏi này lúc này.",
        },
      ]);
    } finally {
      setAsking(false);
    }
  };

  if (loading) {
    return (
      <AppShell title="AI đang biên soạn bài học...">
        <Card className="flex flex-col items-center justify-center p-14 text-center">
          <Loader2 className="mb-4 h-9 w-9 animate-spin text-indigo-600" />
          <h2 className="text-base font-bold">
            Đang tổng hợp bài giảng từ tài liệu gốc của bạn
          </h2>
          <p className="mt-1 max-w-md text-xs text-slate-500">
            AI đang đọc đúng các đoạn tài liệu thuộc buổi học này để trình bày mục tiêu, khái niệm, giải thích chi tiết và ví dụ minh họa.
          </p>
        </Card>
      </AppShell>
    );
  }

  if (!data) {
    return (
      <AppShell title="Không thể tải bài học">
        <Card className="p-8 text-center">
          <p className="text-sm text-rose-600">{error}</p>
          <Button className="mt-4" onClick={() => router.back()}>
            Quay lại
          </Button>
        </Card>
      </AppShell>
    );
  }

  const { studyDay, lesson, quizzes } = data;

  return (
    <AppShell
      title={`Ngày ${studyDay.day_number}: ${lesson.title}`}
      subtitle={`${studyDay.project_title} • ${formatDateVN(studyDay.study_date)} • Dự kiến ${studyDay.estimated_hours}h`}
      action={
        <div className="flex flex-wrap items-center gap-2">
          <Link href={projectHref(studyDay.project_id)}>
            <Button size="sm" variant="outline">
              <ArrowLeft className="h-3.5 w-3.5" />
              Lộ trình
            </Button>
          </Link>
          <Button
            size="sm"
            variant="outline"
            onClick={() => loadLesson(true)}
            disabled={regenerating}
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${regenerating ? "animate-spin" : ""}`}
            />
            Viết lại
          </Button>
          <Button
            size="sm"
            variant={studyDay.status === "completed" ? "secondary" : "primary"}
            onClick={toggleCompleted}
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            {studyDay.status === "completed"
              ? "Đã hoàn thành"
              : "Đánh dấu hoàn thành"}
          </Button>
        </div>
      }
    >
      {error && (
        <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Main Lesson Column */}
        <div className="space-y-6 lg:col-span-8">
          {/* Objectives & Key Points */}
          <Card className="p-6">
            <div className="mb-3 flex items-center gap-2">
              <Badge variant="indigo">Dựa trên tài liệu gốc</Badge>
              <Badge variant="slate">{studyDay.subject}</Badge>
            </div>
            <h2 className="text-lg font-bold">Mục tiêu cần đạt</h2>
            <ul className="mt-3 space-y-2 text-sm text-slate-700 dark:text-slate-300">
              {lesson.objectives.map((obj, idx) => (
                <li key={idx} className="flex items-start gap-2.5">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
                  <span>{obj}</span>
                </li>
              ))}
            </ul>

            {lesson.key_points.length > 0 && (
              <div className="mt-6 border-t pt-5">
                <h3 className="text-sm font-bold">
                  Kiến thức trọng tâm (nhấn biểu tượng dấu trang để lưu ý quan trọng)
                </h3>
                <div className="mt-3 space-y-2">
                  {lesson.key_points.map((kp, idx) => {
                    const saved = lesson.bookmarks.includes(kp);
                    return (
                      <div
                        key={idx}
                        className={`flex items-start justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-sm ${
                          saved
                            ? "border-amber-300 bg-amber-50/70 dark:border-amber-800 dark:bg-amber-950/30"
                            : "border-slate-200/70 bg-slate-50/60 dark:border-slate-800 dark:bg-slate-800/40"
                        }`}
                      >
                        <span>{kp}</span>
                        <button
                          onClick={() => toggleBookmark(kp)}
                          className={`shrink-0 rounded-lg p-1 cursor-pointer ${
                            saved
                              ? "text-amber-600"
                              : "text-slate-400 hover:text-amber-500"
                          }`}
                          title="Đánh dấu kiến thức quan trọng"
                        >
                          <Bookmark
                            className="h-4 w-4"
                            fill={saved ? "currentColor" : "none"}
                          />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </Card>

          {/* Detailed Sections */}
          <Card className="p-6">
            <h2 className="mb-4 flex items-center gap-2 text-lg font-bold">
              <BookOpen className="h-5 w-5 text-indigo-600" />
              Giải thích chi tiết nội dung
            </h2>
            <div className="space-y-6">
              {lesson.detailed_sections.map((sec, idx) => (
                <div
                  key={idx}
                  className="border-b border-slate-200/70 pb-5 last:border-b-0 last:pb-0 dark:border-slate-800"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-base font-bold text-slate-900 dark:text-white">
                      {idx + 1}. {sec.heading}
                    </h3>
                    {sec.source_basis && (
                      <Badge variant="slate">Nguồn: {sec.source_basis}</Badge>
                    )}
                  </div>
                  <p className="mt-2.5 whitespace-pre-line text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                    {sec.content}
                  </p>
                </div>
              ))}
            </div>
          </Card>

          {/* Key Concepts */}
          {lesson.key_concepts.length > 0 && (
            <Card className="p-6">
              <h2 className="mb-4 text-base font-bold">Các khái niệm quan trọng</h2>
              <div className="grid gap-3 sm:grid-cols-2">
                {lesson.key_concepts.map((c, idx) => (
                  <div
                    key={idx}
                    className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/40"
                  >
                    <p className="text-sm font-bold text-indigo-700 dark:text-indigo-300">
                      {c.term}
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                      {c.definition}
                    </p>
                  </div>
                ))}
              </div>
            </Card>
          )}

          {/* Examples */}
          {lesson.examples.length > 0 && (
            <Card className="p-6">
              <h2 className="mb-4 flex items-center gap-2 text-base font-bold">
                <Lightbulb className="h-4 w-4 text-amber-500" />
                Ví dụ minh họa
              </h2>
              <div className="space-y-3">
                {lesson.examples.map((ex, idx) => (
                  <div
                    key={idx}
                    className="rounded-xl border border-amber-200/70 bg-amber-50/40 p-4 dark:border-amber-900/50 dark:bg-amber-950/20"
                  >
                    <p className="text-sm font-semibold">{ex.title}</p>
                    <p className="mt-1 whitespace-pre-line text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                      {ex.description}
                    </p>
                  </div>
                ))}
              </div>
            </Card>
          )}

          {/* Takeaways & Summary */}
          <Card className="p-6">
            <h2 className="text-base font-bold">Những điểm cần ghi nhớ</h2>
            <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm text-slate-700 dark:text-slate-300">
              {lesson.takeaways.map((t, idx) => (
                <li key={idx}>{t}</li>
              ))}
            </ul>
            <div className="mt-5 rounded-xl bg-indigo-50/70 p-4 dark:bg-indigo-950/40">
              <p className="text-xs font-bold uppercase tracking-wider text-indigo-700 dark:text-indigo-300">
                Tóm tắt cuối bài
              </p>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-800 dark:text-slate-200">
                {lesson.summary}
              </p>
            </div>
          </Card>

          {/* Clearly Separated External Notes */}
          {lesson.external_notes.length > 0 && (
            <Card className="border-dashed border-sky-300 bg-sky-50/40 p-6 dark:border-sky-800 dark:bg-sky-950/20">
              <h2 className="mb-3 flex items-center gap-2 text-sm font-bold text-sky-800 dark:text-sky-300">
                <Info className="h-4 w-4" />
                Kiến thức giải thích bổ sung (ngoài tài liệu gốc)
              </h2>
              <div className="space-y-3">
                {lesson.external_notes.map((n, idx) => (
                  <div key={idx} className="text-xs leading-relaxed">
                    <p className="font-semibold text-sky-900 dark:text-sky-200">
                      {n.topic}
                    </p>
                    <p className="mt-0.5 text-slate-700 dark:text-slate-300">
                      {n.explanation}
                    </p>
                  </div>
                ))}
              </div>
            </Card>
          )}
        </div>

        {/* Right Sidebar: Quiz Launcher + AI Q&A Tutor */}
        <div className="space-y-6 lg:col-span-4">
          {/* Quiz Generator Card */}
          <Card className="p-5">
            <h3 className="flex items-center gap-2 text-sm font-bold">
              <ClipboardCheck className="h-4 w-4 text-indigo-600" />
              Kiểm tra kiến thức sau bài học
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              AI tự sinh câu hỏi Trắc nghiệm, Đúng/Sai, Điền khuyết & Trả lời ngắn dựa trực tiếp trên bài học này.
            </p>
            <div className="mt-4 flex items-center justify-between gap-2">
              <label className="text-xs font-medium">Số lượng câu hỏi:</label>
              <select
                value={quizCount}
                onChange={(e) => setQuizCount(Number(e.target.value))}
                className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-900"
              >
                <option value={5}>5 câu</option>
                <option value={7}>7 câu</option>
                <option value={10}>10 câu</option>
              </select>
            </div>
            <Button
              className="mt-4 w-full"
              onClick={handleGenerateQuiz}
              disabled={creatingQuiz}
            >
              {creatingQuiz ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Đang tạo bài kiểm tra...
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  Tạo bài kiểm tra ngay
                </>
              )}
            </Button>

            {quizzes.length > 0 && (
              <div className="mt-4 border-t pt-3">
                <p className="mb-2 text-xs font-semibold text-slate-500">
                  Bài kiểm tra đã tạo
                </p>
                <div className="space-y-1.5">
                  {quizzes.map((q) => (
                    <Link
                      key={q.id}
                      href={quizHref(q.id)}
                      className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-xs hover:bg-indigo-50 dark:bg-slate-800/60"
                    >
                      <span className="truncate font-medium">
                        {q.total_questions} câu hỏi
                      </span>
                      {q.best_score !== null ? (
                        <Badge variant={q.best_score >= 70 ? "emerald" : "amber"}>
                          {Math.round(q.best_score)}/100
                        </Badge>
                      ) : (
                        <Badge variant="slate">Chưa làm</Badge>
                      )}
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </Card>

          {/* AI Q&A Tutor */}
          <Card className="flex flex-col p-5">
            <h3 className="flex items-center gap-2 text-sm font-bold">
              <MessageSquare className="h-4 w-4 text-emerald-600" />
              Hỏi AI về nội dung tài liệu
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              Thắc mắc chỗ nào? Hỏi trực tiếp AI để được giải thích dựa trên tài liệu bạn đã tải lên.
            </p>

            <div className="mt-3 max-h-80 space-y-3 overflow-y-auto pr-1">
              {qaHistory.length === 0 ? (
                <div className="rounded-xl bg-slate-50 p-3 text-xs text-slate-500 dark:bg-slate-800/50">
                  Gợi ý: &ldquo;Giải thích đơn giản hơn khái niệm chính trong bài này?&rdquo; hoặc &ldquo;So sánh hai phương pháp được nhắc đến?&rdquo;
                </div>
              ) : (
                qaHistory.map((item, idx) => (
                  <div key={idx} className="space-y-2 text-xs">
                    <div className="rounded-xl bg-indigo-50 p-3 font-medium text-indigo-900 dark:bg-indigo-950/60 dark:text-indigo-200">
                      Bạn: {item.q}
                    </div>
                    <div className="whitespace-pre-line rounded-xl bg-slate-50 p-3 leading-relaxed text-slate-700 dark:bg-slate-800/70 dark:text-slate-200">
                      {item.a}
                    </div>
                  </div>
                ))
              )}
            </div>

            <form onSubmit={handleAskAI} className="mt-3 flex gap-2">
              <Input
                placeholder="Nhập câu hỏi của bạn..."
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                disabled={asking}
              />
              <Button type="submit" size="md" disabled={asking || !question.trim()}>
                {asking ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
              </Button>
            </form>
          </Card>
        </div>
      </div>
    </AppShell>
  );
}
