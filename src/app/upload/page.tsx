"use client";

import { apiFetch } from "@/lib/api";
import { projectHref } from "@/lib/routes";

import React, { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Upload,
  FileText,
  Trash2,
  Sparkles,
  CheckCircle2,
  AlertCircle,
  Calendar,
  Clock,
  Loader2,
  X,
  Plus,
} from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { Badge, Button, Card, Input, Select } from "@/components/ui/primitives";
import {
  computeAvailableStudyDates,
  formatFileSize,
  toISODate,
} from "@/lib/utils";

interface UploadedDoc {
  id?: string;
  original_name: string;
  file_size?: number;
  status: "uploading" | "parsed" | "error";
  page_count?: number;
  word_count?: number;
  chunk_count?: number;
  error_message?: string;
}

const WEEKDAYS = [
  { id: "weekday:1", label: "T2" },
  { id: "weekday:2", label: "T3" },
  { id: "weekday:3", label: "T4" },
  { id: "weekday:4", label: "T5" },
  { id: "weekday:5", label: "T6" },
  { id: "weekday:6", label: "T7" },
  { id: "weekday:0", label: "CN" },
];

export default function UploadPage() {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const today = toISODate(new Date());
  const defaultDeadline = toISODate(
    new Date(Date.now() + 10 * 24 * 60 * 60 * 1000)
  );

  const [title, setTitle] = useState("");
  const [subject, setSubject] = useState("");
  const [startDate, setStartDate] = useState(today);
  const [deadline, setDeadline] = useState(defaultDeadline);
  const [hoursPerDay, setHoursPerDay] = useState("2");
  const [knowledgeLevel, setKnowledgeLevel] = useState<
    "Beginner" | "Intermediate" | "Advanced"
  >("Beginner");
  const [offWeekdays, setOffWeekdays] = useState<string[]>([]);
  const [offSpecificDates, setOffSpecificDates] = useState<string[]>([]);
  const [newOffDate, setNewOffDate] = useState("");

  const [projectId, setProjectId] = useState<string | null>(null);
  const [documents, setDocuments] = useState<UploadedDoc[]>([]);
  const [uploading, setUploading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState("");
  const [needsApiKey, setNeedsApiKey] = useState(false);

  const allOffDays = useMemo(
    () => [...offWeekdays, ...offSpecificDates],
    [offWeekdays, offSpecificDates]
  );

  const availableDates = useMemo(
    () => computeAvailableStudyDates(startDate, deadline, allOffDays),
    [startDate, deadline, allOffDays]
  );

  const totalHoursAvailable = useMemo(
    () => Number((availableDates.length * (Number(hoursPerDay) || 0)).toFixed(1)),
    [availableDates.length, hoursPerDay]
  );

  const toggleWeekday = (id: string) => {
    setOffWeekdays((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const addSpecificOffDate = () => {
    if (!newOffDate) return;
    if (!offSpecificDates.includes(newOffDate)) {
      setOffSpecificDates((prev) => [...prev, newOffDate].sort());
    }
    setNewOffDate("");
  };

  const ensureProjectExists = async (): Promise<string | null> => {
    if (projectId) {
      await apiFetch(`/api/projects/${projectId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim() || subject.trim() || "Dự án học tập mới",
          subject: subject.trim() || title.trim() || "Tổng hợp",
          start_date: startDate,
          deadline,
          hours_per_day: Number(hoursPerDay) || 2,
          knowledge_level: knowledgeLevel,
          off_days: allOffDays,
        }),
      });
      return projectId;
    }

    const res = await apiFetch("/api/projects", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: title.trim() || subject.trim() || "Dự án học tập mới",
        subject: subject.trim() || title.trim() || "Tổng hợp",
        start_date: startDate,
        deadline,
        hours_per_day: Number(hoursPerDay) || 2,
        knowledge_level: knowledgeLevel,
        off_days: allOffDays,
      }),
    });

    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Không thể tạo dự án");
      return null;
    }
    setProjectId(data.project.id);
    return data.project.id;
  };

  const handleFilesSelected = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setError("");
    setUploading(true);

    try {
      const pid = await ensureProjectExists();
      if (!pid) {
        setUploading(false);
        return;
      }

      const filesArray = Array.from(fileList);
      const pendingEntries: UploadedDoc[] = filesArray.map((f) => ({
        original_name: f.name,
        file_size: f.size,
        status: "uploading",
      }));
      setDocuments((prev) => [...prev, ...pendingEntries]);

      const results: UploadedDoc[] = [];
      const maxSizeMB = Number(process.env.NEXT_PUBLIC_MAX_UPLOAD_MB) || 20;
      for (const file of filesArray) {
        if (file.size > maxSizeMB * 1024 * 1024) {
          results.push({ original_name: file.name, file_size: file.size, status: "error", error_message: `Tệp vượt quá giới hạn ${maxSizeMB}MB cho bản đang chạy.` });
          continue;
        }
        const formData = new FormData();
        formData.append("files", file);
        try {
          const res = await apiFetch(`/api/projects/${pid}/documents`, { method: "POST", body: formData });
          const data = await res.json().catch(() => null);
          if (!res.ok || !data) throw new Error(data?.error || "Không thể tải tệp lên. Vui lòng thử lại.");
          results.push(...(data.documents || []));
        } catch (error) {
          results.push({ original_name: file.name, file_size: file.size, status: "error", error_message: error instanceof Error ? error.message : "Lỗi kết nối khi tải tệp." });
        }
      }
      setDocuments((prev) => [...prev.filter((document) => document.status !== "uploading"), ...results]);
    } catch {
      setError("Lỗi kết nối khi tải lên tài liệu");
      setDocuments((prev) => prev.filter((d) => d.status !== "uploading"));
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleDeleteDoc = async (docId?: string, index?: number) => {
    if (docId) {
      await apiFetch(`/api/documents/${docId}`, { method: "DELETE" });
    }
    setDocuments((prev) =>
      prev.filter((d, i) => (docId ? d.id !== docId : i !== index))
    );
  };

  const handleGeneratePlan = async () => {
    setError("");
    setNeedsApiKey(false);

    if (!title.trim() && !subject.trim()) {
      setError("Vui lòng nhập tên môn học hoặc chủ đề cần học");
      return;
    }

    const parsedDocs = documents.filter((d) => d.status === "parsed");
    if (parsedDocs.length === 0) {
      setError("Vui lòng tải lên ít nhất 1 tài liệu hợp lệ (PDF, DOCX, PPTX, TXT)");
      return;
    }

    if (availableDates.length === 0) {
      setError("Không có ngày học khả dụng nào giữa ngày bắt đầu và deadline");
      return;
    }

    setGenerating(true);
    try {
      const pid = await ensureProjectExists();
      if (!pid) {
        setGenerating(false);
        return;
      }

      const res = await apiFetch(`/api/projects/${pid}/generate-plan`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "generate" }),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "AI không thể tạo lộ trình lúc này");
        if (data.code === "NO_API_KEY") {
          setNeedsApiKey(true);
        }
        return;
      }

      router.push(projectHref(pid));
    } catch {
      setError("Lỗi kết nối khi gọi AI tạo lộ trình");
    } finally {
      setGenerating(false);
    }
  };

  const parsedCount = documents.filter((d) => d.status === "parsed").length;
  const totalWords = documents.reduce((s, d) => s + (d.word_count || 0), 0);

  return (
    <AppShell
      title="Tạo lộ trình học tập mới"
      subtitle="Upload tài liệu & nhập deadline để AI phân tích và xây dựng lộ trình cá nhân hóa"
    >
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Study Info Form */}
        <div className="space-y-6 lg:col-span-7">
          <Card className="p-6">
            <h2 className="mb-4 text-base font-bold">
              Bước 1: Thông tin môn học & Deadline
            </h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Tên dự án / Chủ đề học tập *
                </label>
                <Input
                  placeholder="VD: Ôn thi cuối kỳ Trí tuệ nhân tạo"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Môn học / Lĩnh vực *
                </label>
                <Input
                  placeholder="VD: Machine Learning, Kinh tế vĩ mô..."
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Mức độ kiến thức hiện tại
                </label>
                <Select
                  value={knowledgeLevel}
                  onChange={(e) =>
                    setKnowledgeLevel(
                      e.target.value as "Beginner" | "Intermediate" | "Advanced"
                    )
                  }
                >
                  <option value="Beginner">Beginner (Mới bắt đầu)</option>
                  <option value="Intermediate">Intermediate (Trung bình)</option>
                  <option value="Advanced">Advanced (Nâng cao)</option>
                </Select>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Ngày bắt đầu học
                </label>
                <Input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Ngày Deadline (Thi / Nộp bài) *
                </label>
                <Input
                  type="date"
                  value={deadline}
                  min={startDate}
                  onChange={(e) => setDeadline(e.target.value)}
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Số giờ có thể học mỗi ngày: <strong>{hoursPerDay} giờ/ngày</strong>
                </label>
                <input
                  type="range"
                  min="0.5"
                  max="10"
                  step="0.5"
                  value={hoursPerDay}
                  onChange={(e) => setHoursPerDay(e.target.value)}
                  className="w-full accent-indigo-600"
                />
                <div className="mt-1 flex justify-between text-[11px] text-slate-400">
                  <span>0.5h</span>
                  <span>2h</span>
                  <span>5h</span>
                  <span>8h</span>
                  <span>10h</span>
                </div>
              </div>
            </div>

            {/* Off days */}
            <div className="mt-5 border-t pt-5">
              <label className="mb-2 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Chọn ngày nghỉ cố định trong tuần (không xếp lịch học)
              </label>
              <div className="flex flex-wrap gap-2">
                {WEEKDAYS.map((wd) => {
                  const active = offWeekdays.includes(wd.id);
                  return (
                    <button
                      key={wd.id}
                      type="button"
                      onClick={() => toggleWeekday(wd.id)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                        active
                          ? "bg-rose-100 text-rose-700 ring-1 ring-rose-300 dark:bg-rose-950 dark:text-rose-300"
                          : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300"
                      }`}
                    >
                      {wd.label}
                    </button>
                  );
                })}
              </div>

              <div className="mt-4">
                <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Hoặc thêm ngày bận cụ thể
                </label>
                <div className="flex gap-2">
                  <Input
                    type="date"
                    value={newOffDate}
                    min={startDate}
                    max={deadline}
                    onChange={(e) => setNewOffDate(e.target.value)}
                    className="max-w-xs"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    onClick={addSpecificOffDate}
                  >
                    <Plus className="h-4 w-4" />
                    Thêm ngày nghỉ
                  </Button>
                </div>
                {offSpecificDates.length > 0 && (
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    {offSpecificDates.map((d) => (
                      <Badge key={d} variant="rose">
                        {d}
                        <button
                          type="button"
                          onClick={() =>
                            setOffSpecificDates((prev) =>
                              prev.filter((x) => x !== d)
                            )
                          }
                          className="ml-1 cursor-pointer"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </Badge>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </Card>

          {/* Upload Zone */}
          <Card className="p-6">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-bold">
                Bước 2: Upload tài liệu học tập
              </h2>
              <Badge variant="indigo">PDF • DOCX • PPTX • TXT</Badge>
            </div>

            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                handleFilesSelected(e.dataTransfer.files);
              }}
              onClick={() => fileInputRef.current?.click()}
              className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50/70 px-6 py-10 text-center transition hover:border-indigo-400 hover:bg-indigo-50/30 dark:border-slate-700 dark:bg-slate-900/50 dark:hover:border-indigo-500"
            >
              <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-100 text-indigo-600 dark:bg-indigo-950 dark:text-indigo-400">
                <Upload className="h-6 w-6" />
              </div>
              <p className="text-sm font-semibold">
                Kéo thả hoặc nhấn để chọn một hoặc nhiều tài liệu
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Hỗ trợ PDF, DOCX, PPTX, TXT (tối đa {Number(process.env.NEXT_PUBLIC_MAX_UPLOAD_MB) || 20}MB/tệp). Tự động trích xuất nội dung & chia chunk theo cấu trúc.
              </p>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept=".pdf,.docx,.pptx,.txt,.md"
                className="hidden"
                onChange={(e) => handleFilesSelected(e.target.files)}
              />
            </div>

            {documents.length > 0 && (
              <div className="mt-5 space-y-2.5">
                {documents.map((doc, idx) => (
                  <div
                    key={doc.id || `${doc.original_name}-${idx}`}
                    className="flex items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-950"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <FileText className="h-5 w-5 shrink-0 text-indigo-500" />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">
                          {doc.original_name}
                        </p>
                        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          {doc.file_size !== undefined && (
                            <span>{formatFileSize(doc.file_size)}</span>
                          )}
                          {doc.status === "parsed" && (
                            <>
                              <span>• {doc.word_count?.toLocaleString()} từ</span>
                              <span>• {doc.chunk_count} chunk</span>
                            </>
                          )}
                          {doc.status === "error" && (
                            <span className="text-rose-600">
                              {doc.error_message}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      {doc.status === "uploading" && (
                        <Badge variant="amber">
                          <Loader2 className="h-3 w-3 animate-spin" />
                          Đang trích xuất...
                        </Badge>
                      )}
                      {doc.status === "parsed" && (
                        <Badge variant="emerald">
                          <CheckCircle2 className="h-3 w-3" />
                          Sẵn sàng
                        </Badge>
                      )}
                      {doc.status === "error" && (
                        <Badge variant="rose">
                          <AlertCircle className="h-3 w-3" />
                          Lỗi
                        </Badge>
                      )}
                      {doc.status !== "uploading" && (
                        <button
                          type="button"
                          onClick={() => handleDeleteDoc(doc.id, idx)}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950 cursor-pointer"
                          title="Xóa tài liệu"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>

        {/* Right: Summary & Generate Action */}
        <div className="lg:col-span-5">
          <Card className="sticky top-24 p-6">
            <h3 className="text-base font-bold">Tóm tắt kế hoạch</h3>
            <p className="mt-1 text-xs text-slate-500">
              Hệ thống tự động tính chính xác số ngày học khả dụng dựa trên lịch của bạn.
            </p>

            <div className="mt-5 grid grid-cols-2 gap-3">
              <div className="rounded-xl bg-slate-50 p-3.5 dark:bg-slate-800/60">
                <div className="flex items-center gap-1.5 text-xs text-slate-500">
                  <Calendar className="h-3.5 w-3.5 text-indigo-500" />
                  Số ngày học khả dụng
                </div>
                <p className="mt-1 text-2xl font-bold text-indigo-600 dark:text-indigo-400">
                  {availableDates.length} ngày
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 p-3.5 dark:bg-slate-800/60">
                <div className="flex items-center gap-1.5 text-xs text-slate-500">
                  <Clock className="h-3.5 w-3.5 text-emerald-500" />
                  Tổng thời gian học
                </div>
                <p className="mt-1 text-2xl font-bold text-emerald-600 dark:text-emerald-400">
                  {totalHoursAvailable} giờ
                </p>
              </div>
            </div>

            <div className="mt-4 space-y-2 rounded-xl border border-slate-200/80 p-4 text-xs dark:border-slate-800">
              <div className="flex justify-between">
                <span className="text-slate-500">Tài liệu đã trích xuất</span>
                <span className="font-semibold">{parsedCount} tệp</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Tổng dung lượng văn bản</span>
                <span className="font-semibold">
                  {totalWords.toLocaleString()} từ
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Trình độ</span>
                <span className="font-semibold">{knowledgeLevel}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Ngày nghỉ đã chọn</span>
                <span className="font-semibold">{allOffDays.length} quy tắc</span>
              </div>
            </div>

            {error && (
              <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-300">
                <p className="font-medium">{error}</p>
                {needsApiKey && (
                  <Link
                    href="/settings"
                    className="mt-2 inline-block font-semibold underline"
                  >
                    → Mở trang Cài đặt để nhập Gemini API Key
                  </Link>
                )}
              </div>
            )}

            <Button
              onClick={handleGeneratePlan}
              disabled={uploading || generating || parsedCount === 0}
              size="lg"
              className="mt-5 w-full"
            >
              {generating ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  AI đang đọc tài liệu & lập lộ trình...
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  Phân tích tài liệu & Tạo lộ trình AI
                </>
              )}
            </Button>

            {generating && (
              <p className="mt-3 text-center text-xs text-slate-500">
                Quá trình phân tích tài liệu thật và thiết kế lộ trình thường mất 10–30 giây tùy độ dài tài liệu.
              </p>
            )}
          </Card>
        </div>
      </div>
    </AppShell>
  );
}
