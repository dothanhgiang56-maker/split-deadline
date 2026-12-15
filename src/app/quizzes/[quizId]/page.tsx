"use client";

import { apiFetch } from "@/lib/api";
import { projectHref, lessonHref } from "@/lib/routes";
import { useRouteId } from "@/lib/use-route-id";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  CheckCircle2,
  XCircle,
  Loader2,
  RotateCcw,
  Award,
  AlertTriangle,
} from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { Badge, Button, Card, Input, Textarea } from "@/components/ui/primitives";

interface QuizQuestion {
  id: string;
  question_index: number;
  question_type: "multiple_choice" | "true_false" | "short_answer" | "fill_blank";
  difficulty: "easy" | "medium" | "hard";
  topic_tag: string;
  question_text: string;
  options: string[];
}

interface GradedResult {
  question_id: string;
  question_index: number;
  question_type: string;
  difficulty: string;
  topic_tag: string;
  question_text: string;
  user_answer: string;
  correct_answer: string;
  is_correct: boolean;
  explanation: string;
  ai_feedback?: string | null;
}

interface QuizPayload {
  quiz: {
    id: string;
    project_id: string;
    study_day_id: string | null;
    project_title: string;
    title: string;
    quiz_type: string;
    total_questions: number;
  };
  questions: QuizQuestion[];
  attempts: Array<{
    id: string;
    score: number;
    weak_topics: string[];
    feedback: string;
    completed_at: string;
  }>;
}

const TYPE_LABEL: Record<string, string> = {
  multiple_choice: "Trắc nghiệm",
  true_false: "Đúng / Sai",
  fill_blank: "Điền vào chỗ trống",
  short_answer: "Trả lời ngắn",
};

const DIFF_META: Record<string, { label: string; variant: "emerald" | "amber" | "rose" }> = {
  easy: { label: "Dễ", variant: "emerald" },
  medium: { label: "Trung bình", variant: "amber" },
  hard: { label: "Khó", variant: "rose" },
};

export default function QuizPage() {
  const quizId = useRouteId("quizId");

  const [data, setData] = useState<QuizPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [submission, setSubmission] = useState<{
    score: number;
    correctCount: number;
    totalQuestions: number;
    weakTopics: string[];
    feedback: string;
    results: GradedResult[];
  } | null>(null);
  const [error, setError] = useState("");

  const loadQuiz = useCallback(async () => {
    try {
      const res = await apiFetch(`/api/quizzes/${quizId}`, { cache: "no-store" });
      if (res.ok) {
        setData(await res.json());
      } else {
        setError("Không tìm thấy bài kiểm tra");
      }
    } finally {
      setLoading(false);
    }
  }, [quizId]);

  useEffect(() => {
    loadQuiz();
  }, [loadQuiz]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      const res = await apiFetch(`/api/quizzes/${quizId}/submit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ answers }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Không thể nộp bài");
        return;
      }
      setSubmission(json);
      await loadQuiz();
    } finally {
      setSubmitting(false);
    }
  };

  const handleRetry = () => {
    setSubmission(null);
    setAnswers({});
  };

  if (loading) {
    return (
      <AppShell title="Đang tải bài kiểm tra...">
        <div className="flex h-64 items-center justify-center">
          <Loader2 className="h-7 w-7 animate-spin text-indigo-600" />
        </div>
      </AppShell>
    );
  }

  if (!data) {
    return (
      <AppShell title="Không tìm thấy bài kiểm tra">
        <Card className="p-8 text-center">
          <p className="text-sm text-rose-600">{error}</p>
          <Link href="/plans" className="mt-4 inline-block">
            <Button>Quay lại lộ trình</Button>
          </Link>
        </Card>
      </AppShell>
    );
  }

  const { quiz, questions, attempts } = data;
  const backHref = quiz.study_day_id
    ? lessonHref(quiz.study_day_id)
    : projectHref(quiz.project_id);

  return (
    <AppShell
      title={quiz.title}
      subtitle={`${quiz.project_title} • ${questions.length} câu hỏi • Thang điểm 100`}
      action={
        <Link href={backHref}>
          <Button size="sm" variant="outline">
            <ArrowLeft className="h-3.5 w-3.5" />
            Quay lại
          </Button>
        </Link>
      }
    >
      {error && (
        <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      {/* Result Summary After Submission */}
      {submission ? (
        <div className="space-y-6">
          <Card className="p-6">
            <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
              <div className="flex items-center gap-4">
                <div
                  className={`flex h-16 w-16 items-center justify-center rounded-2xl text-2xl font-extrabold ${
                    submission.score >= 80
                      ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
                      : submission.score >= 60
                      ? "bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300"
                      : "bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300"
                  }`}
                >
                  {submission.score}
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <Award className="h-4 w-4 text-indigo-600" />
                    <h2 className="text-lg font-bold">
                      Điểm số: {submission.score}/100 ({submission.correctCount}/
                      {submission.totalQuestions} câu đúng)
                    </h2>
                  </div>
                  <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                    {submission.feedback}
                  </p>
                </div>
              </div>
              <Button variant="outline" onClick={handleRetry}>
                <RotateCcw className="h-4 w-4" />
                Làm lại
              </Button>
            </div>

            {submission.weakTopics.length > 0 && (
              <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50/70 p-4 dark:border-amber-900 dark:bg-amber-950/30">
                <p className="flex items-center gap-1.5 text-xs font-bold text-amber-800 dark:text-amber-300">
                  <AlertTriangle className="h-4 w-4" />
                  Kiến thức bạn chưa nắm vững cần ôn tập lại:
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {submission.weakTopics.map((topic) => (
                    <Badge key={topic} variant="amber">
                      {topic}
                    </Badge>
                  ))}
                </div>
              </div>
            )}
          </Card>

          {/* Detailed Answer Breakdown */}
          <div className="space-y-4">
            {submission.results.map((r) => (
              <Card
                key={r.question_id}
                className={`border p-5 ${
                  r.is_correct
                    ? "border-emerald-200/80 dark:border-emerald-900/60"
                    : "border-rose-200/80 dark:border-rose-900/60"
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2">
                    {r.is_correct ? (
                      <CheckCircle2 className="h-5 w-5 text-emerald-500" />
                    ) : (
                      <XCircle className="h-5 w-5 text-rose-500" />
                    )}
                    <span className="text-sm font-bold">
                      Câu {r.question_index}
                    </span>
                    <Badge variant="slate">{TYPE_LABEL[r.question_type] || r.question_type}</Badge>
                    <Badge variant="indigo">{r.topic_tag}</Badge>
                  </div>
                  <Badge variant={r.is_correct ? "emerald" : "rose"}>
                    {r.is_correct ? "Đúng" : "Sai"}
                  </Badge>
                </div>

                <p className="mt-3 text-sm font-medium">{r.question_text}</p>

                <div className="mt-3 grid gap-2 text-xs sm:grid-cols-2">
                  <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
                    <span className="text-slate-500">Câu trả lời của bạn: </span>
                    <span className="font-semibold">
                      {r.user_answer || "(Bỏ trống)"}
                    </span>
                  </div>
                  <div className="rounded-xl bg-emerald-50/70 p-3 dark:bg-emerald-950/30">
                    <span className="text-emerald-700 dark:text-emerald-400">
                      Đáp án đúng:{" "}
                    </span>
                    <span className="font-semibold text-emerald-900 dark:text-emerald-200">
                      {r.correct_answer}
                    </span>
                  </div>
                </div>

                <div className="mt-3 rounded-xl bg-indigo-50/50 p-3 text-xs leading-relaxed text-slate-700 dark:bg-indigo-950/30 dark:text-slate-300">
                  <strong>Giải thích: </strong>
                  {r.explanation}
                  {r.ai_feedback && (
                    <span className="mt-1 block italic text-indigo-700 dark:text-indigo-300">
                      Nhận xét chấm ý: {r.ai_feedback}
                    </span>
                  )}
                </div>
              </Card>
            ))}
          </div>
        </div>
      ) : (
        /* Active Quiz Form (NO answers shown before submit!) */
        <form onSubmit={handleSubmit} className="space-y-5">
          {questions.map((q) => {
            const diff = DIFF_META[q.difficulty] || DIFF_META.medium;
            return (
              <Card key={q.id} className="p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex h-6 items-center rounded-md bg-indigo-600 px-2 text-xs font-bold text-white">
                      Câu {q.question_index}
                    </span>
                    <Badge variant="slate">
                      {TYPE_LABEL[q.question_type] || q.question_type}
                    </Badge>
                    <Badge variant={diff.variant}>{diff.label}</Badge>
                  </div>
                  <span className="text-xs text-slate-500">{q.topic_tag}</span>
                </div>

                <p className="mt-3 text-sm font-semibold leading-relaxed">
                  {q.question_text}
                </p>

                <div className="mt-4">
                  {q.question_type === "multiple_choice" ||
                  q.question_type === "true_false" ? (
                    <div className="space-y-2">
                      {(q.options.length > 0
                        ? q.options
                        : ["Đúng", "Sai"]
                      ).map((opt, idx) => {
                        const checked = answers[q.id] === opt;
                        return (
                          <label
                            key={idx}
                            className={`flex cursor-pointer items-center gap-3 rounded-xl border px-4 py-3 text-sm transition ${
                              checked
                                ? "border-indigo-500 bg-indigo-50/70 font-medium dark:bg-indigo-950/50"
                                : "border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/50"
                            }`}
                          >
                            <input
                              type="radio"
                              name={`q-${q.id}`}
                              value={opt}
                              checked={checked}
                              onChange={() =>
                                setAnswers((prev) => ({ ...prev, [q.id]: opt }))
                              }
                              className="accent-indigo-600"
                            />
                            <span>{opt}</span>
                          </label>
                        );
                      })}
                    </div>
                  ) : q.question_type === "fill_blank" ? (
                    <Input
                      placeholder="Nhập từ hoặc cụm từ cần điền vào chỗ trống..."
                      value={answers[q.id] || ""}
                      onChange={(e) =>
                        setAnswers((prev) => ({
                          ...prev,
                          [q.id]: e.target.value,
                        }))
                      }
                    />
                  ) : (
                    <Textarea
                      rows={3}
                      placeholder="Nhập câu trả lời ngắn gọn của bạn..."
                      value={answers[q.id] || ""}
                      onChange={(e) =>
                        setAnswers((prev) => ({
                          ...prev,
                          [q.id]: e.target.value,
                        }))
                      }
                    />
                  )}
                </div>
              </Card>
            );
          })}

          <div className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <p className="text-xs text-slate-500">
              Đã trả lời{" "}
              <strong>
                {Object.values(answers).filter((v) => v.trim()).length}/
                {questions.length}
              </strong>{" "}
              câu hỏi
            </p>
            <Button type="submit" size="lg" disabled={submitting}>
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Đang chấm bài...
                </>
              ) : (
                "Nộp bài & Xem kết quả"
              )}
            </Button>
          </div>
        </form>
      )}

      {/* Attempt History */}
      {attempts.length > 0 && (
        <Card className="mt-8 p-5">
          <h3 className="mb-3 text-sm font-bold">
            Lịch sử làm bài ({attempts.length} lần)
          </h3>
          <div className="space-y-2">
            {attempts.map((a, idx) => (
              <div
                key={a.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-4 py-2.5 text-xs dark:bg-slate-800/60"
              >
                <span className="font-medium">
                  Lần {attempts.length - idx} • {a.completed_at.slice(0, 16).replace("T", " ")}
                </span>
                <div className="flex items-center gap-2">
                  {a.weak_topics.length > 0 && (
                    <span className="text-slate-500">
                      Cần ôn: {a.weak_topics.slice(0, 2).join(", ")}
                    </span>
                  )}
                  <Badge variant={a.score >= 70 ? "emerald" : "amber"}>
                    {Math.round(a.score)}/100
                  </Badge>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}
    </AppShell>
  );
}
