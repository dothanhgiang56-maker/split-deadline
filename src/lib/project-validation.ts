import { z } from "zod";
import { computeAvailableStudyDates, isISODate } from "@/lib/utils";

export const projectSchema = z.object({
  title: z.string().trim().min(2, "Tên môn học/chủ đề tối thiểu 2 ký tự").max(160),
  subject: z.string().trim().min(1, "Vui lòng nhập môn học").max(120),
  description: z.string().max(1000).optional().default(""),
  start_date: z.string().refine(isISODate, "Ngày bắt đầu không hợp lệ"),
  deadline: z.string().refine(isISODate, "Ngày deadline không hợp lệ"),
  hours_per_day: z.number().finite().min(0.5, "Tối thiểu 0.5 giờ/ngày").max(16, "Tối đa 16 giờ/ngày"),
  knowledge_level: z.enum(["Beginner", "Intermediate", "Advanced"]),
  off_days: z.array(z.string().refine((value) => /^weekday:[0-6]$/.test(value) || isISODate(value), "Ngày nghỉ không hợp lệ")).optional().default([]),
}).refine((data) => computeAvailableStudyDates(data.start_date, data.deadline, data.off_days).length > 0, {
  message: "Không có ngày học khả dụng giữa ngày bắt đầu và deadline. Vui lòng kiểm tra ngày học và ngày nghỉ.",
});
