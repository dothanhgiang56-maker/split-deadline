"use client";

import { apiFetch } from "@/lib/api";
import { projectHref } from "@/lib/routes";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  CalendarDays,
  FileText,
  ArrowRight,
  Plus,
  Trash2,
  AlertTriangle,
} from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { Badge, Button, Card, ProgressBar } from "@/components/ui/primitives";
import { formatDateVN, getDaysRemaining } from "@/lib/utils";

interface ProjectItem {
  id: string;
  title: string;
  subject: string;
  start_date: string;
  deadline: string;
  hours_per_day: number;
  knowledge_level: string;
  status: string;
  warning_message: string | null;
  document_count: number;
  total_words: number;
  total_study_days: number;
  completed_study_days: number;
  progress_percent: number;
}

export default function PlansListPage() {
  const [projects, setProjects] = useState<ProjectItem[]>([]);
  const [loading, setLoading] = useState(true);

  const loadProjects = async () => {
    try {
      const res = await apiFetch("/api/projects", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setProjects(data.projects || []);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProjects();
  }, []);

  const handleDelete = async (id: string) => {
    if (!confirm("Bạn có chắc muốn xóa dự án học tập này và toàn bộ bài học liên quan?")) {
      return;
    }
    await apiFetch(`/api/projects/${id}`, { method: "DELETE" });
    setProjects((prev) => prev.filter((p) => p.id !== id));
  };

  return (
    <AppShell
      title="Lộ trình học tập của bạn"
      subtitle="Quản lý tất cả các môn học và lộ trình do AI xây dựng"
      action={
        <Link href="/upload">
          <Button size="sm">
            <Plus className="h-4 w-4" />
            Tạo lộ trình mới
          </Button>
        </Link>
      }
    >
      {loading ? (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <Card key={i} className="h-52 animate-pulse bg-slate-100 dark:bg-slate-800" />
          ))}
        </div>
      ) : projects.length === 0 ? (
        <Card className="flex flex-col items-center justify-center p-12 text-center">
          <CalendarDays className="mb-3 h-10 w-10 text-indigo-500" />
          <h2 className="text-lg font-bold">Chưa có lộ trình học tập nào</h2>
          <p className="mt-1 max-w-md text-sm text-slate-500">
            Hãy upload tài liệu (PDF, DOCX, PPTX, TXT) và nhập deadline để AI tự động thiết kế lộ trình tối ưu cho bạn.
          </p>
          <Link href="/upload" className="mt-5">
            <Button>
              <Plus className="h-4 w-4" />
              Tạo lộ trình đầu tiên
            </Button>
          </Link>
        </Card>
      ) : (
        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {projects.map((p) => {
            const daysLeft = getDaysRemaining(p.deadline);
            return (
              <Card
                key={p.id}
                className="flex flex-col justify-between p-5 transition hover:border-indigo-300 dark:hover:border-indigo-700"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <Badge variant="indigo">{p.subject}</Badge>
                    <Badge
                      variant={
                        daysLeft <= 2
                          ? "rose"
                          : daysLeft <= 5
                          ? "amber"
                          : "slate"
                      }
                    >
                      {daysLeft >= 0 ? `Còn ${daysLeft} ngày` : "Quá hạn"}
                    </Badge>
                  </div>

                  <h3 className="mt-3 text-base font-bold leading-snug">
                    {p.title}
                  </h3>

                  <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
                    <span className="inline-flex items-center gap-1">
                      <FileText className="h-3.5 w-3.5" />
                      {p.document_count} tài liệu
                    </span>
                    <span>Deadline: {formatDateVN(p.deadline)}</span>
                    <span>{p.hours_per_day}h/ngày</span>
                  </div>

                  {p.warning_message && (
                    <div className="mt-3 flex items-start gap-2 rounded-xl bg-amber-50 p-2.5 text-xs text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <span className="line-clamp-2">{p.warning_message}</span>
                    </div>
                  )}

                  <div className="mt-4">
                    <div className="mb-1.5 flex items-center justify-between text-xs">
                      <span className="text-slate-500">
                        Tiến độ ({p.completed_study_days}/{p.total_study_days} buổi)
                      </span>
                      <span className="font-semibold">{p.progress_percent}%</span>
                    </div>
                    <ProgressBar value={p.progress_percent} />
                  </div>
                </div>

                <div className="mt-5 flex items-center justify-between border-t pt-4">
                  <button
                    onClick={() => handleDelete(p.id)}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950 cursor-pointer"
                    title="Xóa dự án"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                  <Link href={projectHref(p.id)}>
                    <Button size="sm">
                      Mở lộ trình
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Button>
                  </Link>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </AppShell>
  );
}
