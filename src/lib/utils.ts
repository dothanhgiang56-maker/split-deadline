import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatDateVN(dateStr: string): string {
  if (!dateStr) return "—";
  const d = new Date(dateStr.includes("T") ? dateStr : `${dateStr}T00:00:00`);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

export function toISODate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function getDaysRemaining(deadlineStr: string): number {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const deadline = new Date(`${deadlineStr}T00:00:00`);
  const diffMs = deadline.getTime() - today.getTime();
  return Math.ceil(diffMs / (1000 * 60 * 60 * 24));
}

export function isISODate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/**
 * Computes exact list of available study dates (YYYY-MM-DD) between startDate and deadline (inclusive),
 * excluding any offDays (specific YYYY-MM-DD dates OR weekday numbers 0=Sun..6=Sat encoded as "weekday:0").
 */
export function computeAvailableStudyDates(
  startDateStr: string,
  deadlineStr: string,
  offDays: string[] = []
): string[] {
  if (!isISODate(startDateStr) || !isISODate(deadlineStr)) return [];
  const start = new Date(`${startDateStr}T00:00:00`);
  const end = new Date(`${deadlineStr}T00:00:00`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) {
    return [];
  }

  const offDateSet = new Set<string>();
  const offWeekdaySet = new Set<number>();

  for (const item of offDays) {
    if (item.startsWith("weekday:")) {
      const wd = Number(item.replace("weekday:", ""));
      if (!Number.isNaN(wd)) offWeekdaySet.add(wd);
    } else {
      offDateSet.add(item);
    }
  }

  const result: string[] = [];
  const cursor = new Date(start);
  while (cursor <= end) {
    const iso = toISODate(cursor);
    if (!offDateSet.has(iso) && !offWeekdaySet.has(cursor.getDay())) {
      result.push(iso);
    }
    cursor.setDate(cursor.getDate() + 1);
  }
  return result;
}

export function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function estimateTokens(text: string): number {
  // Conservative token estimate (~3.5 chars/token for mixed Vietnamese + English)
  return Math.ceil(text.length / 3.5);
}
