import { z } from "zod";

const text = z.string().trim().min(1);
const strings = z.array(z.string());
const difficulty = z.enum(["basic", "intermediate", "advanced"]);
const priority = z.enum(["high", "medium", "low"]);

export const analysisSchema = z.object({
  overview: text,
  total_estimated_hours: z.number().finite().positive(),
  chapters: z.array(z.object({ name: text, description: z.string(), difficulty })),
  topics: z.array(z.object({
    id: text, chapter: text, title: text, summary: z.string(), difficulty, priority,
    estimated_hours: z.number().finite().positive(),
    prerequisites: strings, key_concepts: strings, source_chunk_ids: strings,
  })).min(1),
  core_priorities: strings,
});

export const studyPlanSchema = z.object({
  feasibility_status: z.enum(["comfortable", "feasible", "tight", "insufficient"]),
  feasibility_note: z.string(), summary: z.string(),
  total_estimated_hours: z.number().finite().positive(),
  days: z.array(z.object({
    day_number: z.number().int().positive(), study_date: z.string(), title: text,
    day_type: z.enum(["learning", "review", "exam", "final_review"]),
    topics: strings, objectives: strings,
    estimated_hours: z.number().finite().positive().max(16),
    difficulty, priority, source_chunk_ids: strings,
  })).min(1),
});

export const lessonSchema = z.object({
  title: text, objectives: strings, key_points: strings,
  detailed_sections: z.array(z.object({ heading: text, content: text, source_basis: z.string() })).min(1),
  key_concepts: z.array(z.object({ term: text, definition: text })),
  examples: z.array(z.object({ title: text, description: text })),
  takeaways: strings, summary: z.string(),
  external_notes: z.array(z.object({ topic: text, explanation: text })),
});

export const quizSchema = z.object({
  title: text,
  questions: z.array(z.object({
    question_type: z.enum(["multiple_choice", "true_false", "short_answer", "fill_blank"]),
    difficulty: z.enum(["easy", "medium", "hard"]),
    topic_tag: text, question_text: text, options: strings,
    correct_answer: text, explanation: z.string(),
  }).refine((question) => {
    if (question.question_type === "multiple_choice") {
      return question.options.length === 4 && new Set(question.options).size === 4 && question.options.includes(question.correct_answer);
    }
    if (question.question_type === "true_false") {
      return question.options.length === 2 && question.options.includes("Đúng") && question.options.includes("Sai") && question.options.includes(question.correct_answer);
    }
    return question.options.length === 0;
  }, "Phương án và đáp án câu hỏi không hợp lệ")).min(1).max(15),
});

export const gradingSchema = z.object({
  results: z.record(z.object({ is_correct: z.boolean(), feedback: z.string() })),
});
