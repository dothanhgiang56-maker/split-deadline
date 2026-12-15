"use client";

import React from "react";
import Link from "next/link";
import {
  GraduationCap,
  Upload,
  BrainCircuit,
  CalendarCheck,
  ClipboardCheck,
  TrendingUp,
  ArrowRight,
  FileText,
  Sparkles,
  ShieldCheck,
  Sun,
  Moon,
} from "lucide-react";
import { useTheme } from "@/components/theme-provider";
import { useAuth } from "@/components/auth-provider";

export default function LandingPage() {
  const { theme, toggleTheme } = useTheme();
  const { user } = useAuth();

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/80 backdrop-blur-md dark:border-slate-800 dark:bg-slate-950/80">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white">
              <GraduationCap className="h-5 w-5" />
            </div>
            <span className="text-base font-bold tracking-tight">
              AI Study Planner
            </span>
          </div>
          <div className="flex items-center gap-3">
            <button
              onClick={toggleTheme}
              className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
              aria-label="Toggle theme"
            >
              {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            {user ? (
              <Link
                href="/dashboard"
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
              >
                Vào Dashboard
                <ArrowRight className="h-4 w-4" />
              </Link>
            ) : (
              <>
                <Link
                  href="/login"
                  className="rounded-xl px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  Đăng nhập
                </Link>
                <Link
                  href="/register"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
                >
                  Bắt đầu miễn phí
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="relative overflow-hidden py-20 sm:py-28">
        <div className="mx-auto max-w-5xl px-4 text-center sm:px-6">
          <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-indigo-200 bg-indigo-50 px-4 py-1.5 text-xs font-semibold text-indigo-700 dark:border-indigo-900 dark:bg-indigo-950/60 dark:text-indigo-300">
            <Sparkles className="h-3.5 w-3.5" />
            Smart Learning Roadmap từ tài liệu thật của bạn
          </div>
          <h1 className="mx-auto max-w-3xl text-4xl font-extrabold tracking-tight text-slate-900 dark:text-white sm:text-5xl lg:text-6xl">
            Biến đống tài liệu thành{" "}
            <span className="text-indigo-600 dark:text-indigo-400">
              lộ trình học tập thông minh
            </span>{" "}
            theo đúng deadline
          </h1>
          <p className="mx-auto mt-6 max-w-2xl text-base leading-relaxed text-slate-600 dark:text-slate-400 sm:text-lg">
            Upload PDF, DOCX, PPTX hoặc TXT và nhập ngày thi. AI sẽ đọc toàn bộ tài liệu, phân loại độ khó, chia lịch học cân đối theo từng ngày, biên soạn bài học trọng tâm và tạo quiz chấm điểm tự động.
          </p>
          <div className="mt-10 flex flex-wrap items-center justify-center gap-4">
            <Link
              href={user ? "/upload" : "/register"}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-6 py-3.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700"
            >
              Tạo lộ trình học ngay
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/login"
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-6 py-3.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Đăng nhập tài khoản
            </Link>
          </div>
        </div>
      </section>

      {/* Feature Grid */}
      <section className="border-t border-slate-200/70 bg-white py-20 dark:border-slate-800 dark:bg-slate-900/50">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="mb-14 text-center">
            <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">
              Quy trình học tập khép kín 6 bước
            </h2>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
              Mọi bài giảng và câu hỏi đều bám sát nội dung tài liệu bạn tải lên, không bịa kiến thức.
            </p>
          </div>

          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {[
              {
                icon: Upload,
                title: "1. Trích xuất đa định dạng",
                desc: "Hỗ trợ nhiều file PDF, DOCX, PPTX, TXT cùng lúc. Giữ cấu trúc chương mục và tự động chia chunk cho tài liệu dài.",
              },
              {
                icon: BrainCircuit,
                title: "2. AI Phân tích độ khó & ưu tiên",
                desc: "Phân loại kiến thức Cơ bản, Trung bình, Nâng cao, xác định mối liên hệ tiên quyết và nội dung cốt lõi cần ưu tiên.",
              },
              {
                icon: CalendarCheck,
                title: "3. Lộ trình thông minh theo Deadline",
                desc: "Tự động trừ ngày nghỉ, cân đối khối lượng theo số giờ học/ngày, chèn buổi ôn tập & tổng ôn. Cảnh báo nếu deadline quá gấp.",
              },
              {
                icon: FileText,
                title: "4. Bài giảng có căn cứ & AI Tutor",
                desc: "Tổng hợp mục tiêu, kiến thức trọng tâm, khái niệm, ví dụ, tóm tắt từ tài liệu gốc. Có khung hỏi đáp trực tiếp với AI.",
              },
              {
                icon: ClipboardCheck,
                title: "5. Quiz đa dạng & chấm điểm 100",
                desc: "Tự sinh câu hỏi Trắc nghiệm, Đúng/Sai, Trả lời ngắn, Điền khuyết kèm giải thích chi tiết và chỉ ra điểm yếu.",
              },
              {
                icon: TrendingUp,
                title: "6. Theo dõi tiến độ & Điều chỉnh lịch",
                desc: "Dashboard trực quan với biểu đồ, cảnh báo deadline, gợi ý ôn tập chủ đề yếu và tái lập lịch khi bị trễ tiến độ.",
              },
            ].map((feat) => {
              const Icon = feat.icon;
              return (
                <div
                  key={feat.title}
                  className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-6 transition hover:border-indigo-300 dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950 dark:text-indigo-400">
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="text-base font-semibold">{feat.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                    {feat.desc}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Security Banner */}
      <section className="py-14">
        <div className="mx-auto max-w-4xl px-4 sm:px-6">
          <div className="flex flex-col items-center justify-between gap-6 rounded-2xl border border-indigo-200/70 bg-indigo-50/70 p-6 sm:flex-row dark:border-indigo-900/60 dark:bg-indigo-950/30">
            <div className="flex items-start gap-4">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white">
                <ShieldCheck className="h-6 w-6" />
              </div>
              <div>
                <h3 className="text-base font-bold">Bảo mật API Key & Linh hoạt AI Provider</h3>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                  Hỗ trợ Gemini API (Free Tier) hoặc OpenAI-compatible API. API Key được mã hóa AES-256-GCM ở server và không bao giờ lộ ra frontend.
                </p>
              </div>
            </div>
            <Link
              href={user ? "/settings" : "/register"}
              className="shrink-0 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-indigo-700"
            >
              Khám phá ngay
            </Link>
          </div>
        </div>
      </section>

      <footer className="border-t border-slate-200/80 py-8 text-center text-xs text-slate-500 dark:border-slate-800">
        AI Study Planner – Smart Learning Roadmap
      </footer>
    </div>
  );
}
