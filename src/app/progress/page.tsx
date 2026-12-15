"use client";

import { apiFetch } from "@/lib/api";

import React, { useEffect, useState } from "react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  LineChart,
  Line,
  CartesianGrid,
} from "recharts";
import { AlertTriangle, History, TrendingUp, BarChart3 } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { Badge, Card } from "@/components/ui/primitives";

interface AnalyticsPayload {
  overview: {
    overallCompletion: number;
    completedLessons: number;
    remainingLessons: number;
    avgQuizScore: number | null;
    totalQuizAttempts: number;
  };
  projectSummaries: Array<{
    id: string;
    title: string;
    progressPercent: number;
    completedDays: number;
    totalDays: number;
  }>;
  weakTopics: Array<{ topic: string; count: number }>;
  quizTrend: Array<{
    index: number;
    name: string;
    score: number;
    date: string;
  }>;
  recentHistory: Array<{
    id: string;
    event_type: string;
    minutes_spent: number;
    recorded_at: string;
    project_title: string;
  }>;
}

const EVENT_LABEL: Record<string, string> = {
  plan_generated: "Tạo / Cập nhật lộ trình AI",
  day_completed: "Hoàn thành buổi học",
  day_status_updated: "Cập nhật trạng thái buổi học",
  quiz_completed: "Hoàn thành bài kiểm tra",
};

export default function ProgressPage() {
  const [data, setData] = useState<AnalyticsPayload | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch("/api/analytics", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => setData(json))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <AppShell title="Tiến độ & Phân tích">
        <div className="grid gap-6 lg:grid-cols-2">
          <Card className="h-80 animate-pulse bg-slate-100 dark:bg-slate-800" />
          <Card className="h-80 animate-pulse bg-slate-100 dark:bg-slate-800" />
        </div>
      </AppShell>
    );
  }

  const projects = data?.projectSummaries || [];
  const quizTrend = data?.quizTrend || [];
  const weakTopics = data?.weakTopics || [];
  const history = data?.recentHistory || [];

  return (
    <AppShell
      title="Tiến độ & Phân tích Học tập"
      subtitle="Biểu đồ trực quan về mức độ hoàn thành, điểm số bài kiểm tra và chủ đề cần củng cố"
    >
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Project Completion Chart */}
        <Card className="p-6">
          <h2 className="mb-1 flex items-center gap-2 text-sm font-bold">
            <BarChart3 className="h-4 w-4 text-indigo-600" />
            Phần trăm hoàn thành theo dự án (%)
          </h2>
          <p className="mb-4 text-xs text-slate-500">
            So sánh tiến độ giữa các môn học đang theo đuổi
          </p>
          {projects.length === 0 ? (
            <div className="flex h-60 items-center justify-center text-xs text-slate-500">
              Chưa có dữ liệu dự án
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={projects.map((p) => ({
                    name: p.title.length > 16 ? `${p.title.slice(0, 16)}…` : p.title,
                    progress: p.progressPercent,
                  }))}
                >
                  <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                  <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar
                    dataKey="progress"
                    name="Hoàn thành (%)"
                    fill="#4f46e5"
                    radius={[8, 8, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>

        {/* Quiz Score Trend Chart */}
        <Card className="p-6">
          <h2 className="mb-1 flex items-center gap-2 text-sm font-bold">
            <TrendingUp className="h-4 w-4 text-emerald-600" />
            Xu hướng điểm kiểm tra (Thang 100)
          </h2>
          <p className="mb-4 text-xs text-slate-500">
            Theo dõi sự cải thiện khả năng ghi nhớ qua từng bài kiểm tra
          </p>
          {quizTrend.length === 0 ? (
            <div className="flex h-60 items-center justify-center text-xs text-slate-500">
              Chưa có bài kiểm tra nào được chấm điểm
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={quizTrend}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                  <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Line
                    type="monotone"
                    dataKey="score"
                    name="Điểm số"
                    stroke="#10b981"
                    strokeWidth={2.5}
                    dot={{ r: 4 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        {/* Weak Topics */}
        <Card className="p-6">
          <h2 className="mb-3 flex items-center gap-2 text-sm font-bold">
            <AlertTriangle className="h-4 w-4 text-amber-500" />
            Đề xuất ôn tập các kiến thức còn yếu
          </h2>
          {weakTopics.length === 0 ? (
            <p className="text-xs text-slate-500">
              Chưa có chủ đề yếu nào được ghi nhận.
            </p>
          ) : (
            <div className="space-y-2.5">
              {weakTopics.map((w) => (
                <div
                  key={w.topic}
                  className="flex items-center justify-between rounded-xl bg-amber-50/70 px-4 py-3 text-xs dark:bg-amber-950/30"
                >
                  <span className="font-semibold">{w.topic}</span>
                  <Badge variant="amber">Sai {w.count} câu</Badge>
                </div>
              ))}
            </div>
          )}
        </Card>

        {/* Learning History */}
        <Card className="p-6">
          <h2 className="mb-3 flex items-center gap-2 text-sm font-bold">
            <History className="h-4 w-4 text-indigo-500" />
            Lịch sử hoạt động học tập gần đây
          </h2>
          {history.length === 0 ? (
            <p className="text-xs text-slate-500">Chưa có lịch sử hoạt động.</p>
          ) : (
            <div className="space-y-2.5">
              {history.map((h) => (
                <div
                  key={h.id}
                  className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-4 py-2.5 text-xs dark:bg-slate-800/60"
                >
                  <div className="min-w-0">
                    <p className="font-medium">
                      {EVENT_LABEL[h.event_type] || h.event_type}
                    </p>
                    <p className="truncate text-[11px] text-slate-500">
                      {h.project_title}
                    </p>
                  </div>
                  <span className="shrink-0 text-[11px] text-slate-400">
                    {h.recorded_at.slice(0, 16).replace("T", " ")}
                  </span>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </AppShell>
  );
}
