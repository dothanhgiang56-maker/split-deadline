import { generateJSON, generateText } from "@/lib/ai/client";
import { analysisSchema, gradingSchema, lessonSchema, quizSchema, studyPlanSchema } from "@/lib/ai/schemas";

export interface DocumentChunkRecord {
  id: string;
  document_id: string;
  chunk_index: number;
  section_title: string;
  content: string;
  token_estimate: number;
}

export interface AnalyzedTopic {
  id: string;
  chapter: string;
  title: string;
  summary: string;
  difficulty: "basic" | "intermediate" | "advanced";
  priority: "high" | "medium" | "low";
  estimated_hours: number;
  prerequisites: string[];
  key_concepts: string[];
  source_chunk_ids: string[];
}

export interface DocumentAnalysis {
  overview: string;
  total_estimated_hours: number;
  chapters: Array<{
    name: string;
    description: string;
    difficulty: "basic" | "intermediate" | "advanced";
  }>;
  topics: AnalyzedTopic[];
  core_priorities: string[];
}

export interface GeneratedStudyDay {
  day_number: number;
  study_date: string;
  title: string;
  day_type: "learning" | "review" | "exam" | "final_review";
  topics: string[];
  objectives: string[];
  estimated_hours: number;
  difficulty: "basic" | "intermediate" | "advanced";
  priority: "high" | "medium" | "low";
  source_chunk_ids: string[];
}

export interface GeneratedStudyPlan {
  feasibility_status: "comfortable" | "feasible" | "tight" | "insufficient";
  feasibility_note: string;
  summary: string;
  total_estimated_hours: number;
  days: GeneratedStudyDay[];
}

export interface GeneratedLesson {
  title: string;
  objectives: string[];
  key_points: string[];
  detailed_sections: Array<{
    heading: string;
    content: string;
    source_basis: string;
  }>;
  key_concepts: Array<{
    term: string;
    definition: string;
  }>;
  examples: Array<{
    title: string;
    description: string;
  }>;
  takeaways: string[];
  summary: string;
  external_notes: Array<{
    topic: string;
    explanation: string;
  }>;
}

export interface GeneratedQuiz {
  title: string;
  questions: Array<{
    question_type: "multiple_choice" | "true_false" | "short_answer" | "fill_blank";
    difficulty: "easy" | "medium" | "hard";
    topic_tag: string;
    question_text: string;
    options: string[];
    correct_answer: string;
    explanation: string;
  }>;
}

const MAX_TOKENS_PER_ANALYSIS_BATCH = 16000;

function batchChunks(chunks: DocumentChunkRecord[]): DocumentChunkRecord[][] {
  const batches: DocumentChunkRecord[][] = [];
  let current: DocumentChunkRecord[] = [];
  let currentTokens = 0;

  for (const chunk of chunks) {
    const tokens = chunk.token_estimate || Math.ceil(chunk.content.length / 3.5);
    if (current.length > 0 && currentTokens + tokens > MAX_TOKENS_PER_ANALYSIS_BATCH) {
      batches.push(current);
      current = [];
      currentTokens = 0;
    }
    current.push(chunk);
    currentTokens += tokens;
  }
  if (current.length > 0) batches.push(current);
  return batches;
}

function formatChunksForPrompt(chunks: DocumentChunkRecord[]): string {
  return chunks
    .map(
      (c) =>
        `[CHUNK_ID: ${c.id}] [SECTION: ${c.section_title}]\n${c.content.slice(0, 12000)}`
    )
    .join("\n\n---\n\n");
}

/**
 * Step 3: Analyze uploaded documents using Map-Reduce when content is long.
 */
export async function analyzeProjectDocuments(
  userId: string,
  chunks: DocumentChunkRecord[],
  projectInfo: {
    subject: string;
    knowledge_level: string;
    hours_per_day: number;
  }
): Promise<DocumentAnalysis> {
  const batches = batchChunks(chunks);

  const systemPrompt = `Bạn là một chuyên gia thiết kế chương trình đào tạo và phân tích học liệu.
Nhiệm vụ: Đọc kỹ NỘI DUNG THỰC TẾ trong các đoạn tài liệu (chunks) được cung cấp và phân tích thành cấu trúc kiến thức chuẩn xác.
NGUYÊN TẮC BẮT BUỘC:
1. Chỉ dựa trên nội dung thực tế trong tài liệu. KHÔNG bịa chủ đề không có trong tài liệu.
2. Không bỏ sót chương/mục/kiến thức quan trọng nào.
3. Gắn chính xác các CHUNK_ID tương ứng vào source_chunk_ids của mỗi chủ đề.
4. Phân loại đúng độ khó (basic, intermediate, advanced) và độ ưu tiên (high, medium, low).
5. Trả về JSON thuần theo đúng cấu trúc yêu cầu, viết bằng tiếng Việt rõ ràng.`;

  if (batches.length === 1) {
    const userPrompt = `Môn học: ${projectInfo.subject}
Trình độ người học: ${projectInfo.knowledge_level}
Số giờ học/ngày: ${projectInfo.hours_per_day}

Dưới đây là toàn bộ nội dung tài liệu (có gắn CHUNK_ID):
${formatChunksForPrompt(batches[0])}

Hãy trả về JSON với cấu trúc chính xác sau:
{
  "overview": "Tóm tắt tổng quan nội dung toàn bộ tài liệu (2-4 câu)",
  "total_estimated_hours": 12.5,
  "chapters": [
    { "name": "Tên chương/phần", "description": "Mô tả ngắn", "difficulty": "basic" }
  ],
  "topics": [
    {
      "id": "t1",
      "chapter": "Tên chương",
      "title": "Tên chủ đề cụ thể",
      "summary": "Tóm tắt kiến thức chính của chủ đề này",
      "difficulty": "basic | intermediate | advanced",
      "priority": "high | medium | low",
      "estimated_hours": 1.5,
      "prerequisites": ["t0"],
      "key_concepts": ["Khái niệm 1", "Khái niệm 2"],
      "source_chunk_ids": ["chunk_id_thực_tế"]
    }
  ],
  "core_priorities": ["Kiến thức cốt lõi bắt buộc nắm 1", "Kiến thức cốt lõi 2"]
}`;

    return generateJSON<DocumentAnalysis>(userId, systemPrompt, userPrompt, analysisSchema);
  }

  // Map step: analyze each batch independently
  const partialAnalyses: DocumentAnalysis[] = [];
  for (let i = 0; i < batches.length; i++) {
    const batchPrompt = `Đây là PHẦN ${i + 1}/${batches.length} của tài liệu môn "${projectInfo.subject}" (Trình độ: ${projectInfo.knowledge_level}).
Hãy trích xuất tất cả chương, chủ đề, khái niệm và ước lượng thời gian học từ các đoạn sau:

${formatChunksForPrompt(batches[i])}

Trả về JSON theo đúng cấu trúc:
{
  "overview": "Tóm tắt phần này",
  "total_estimated_hours": 6.0,
  "chapters": [{ "name": "...", "description": "...", "difficulty": "basic" }],
  "topics": [
    {
      "id": "b${i + 1}_t1",
      "chapter": "...",
      "title": "...",
      "summary": "...",
      "difficulty": "basic | intermediate | advanced",
      "priority": "high | medium | low",
      "estimated_hours": 1.5,
      "prerequisites": [],
      "key_concepts": ["..."],
      "source_chunk_ids": ["chunk_id_thực_tế"]
    }
  ],
  "core_priorities": ["..."]
}`;
    const part = await generateJSON<DocumentAnalysis>(
      userId,
      systemPrompt,
      batchPrompt,
      analysisSchema
    );
    partialAnalyses.push(part);
  }

  // Reduce step: synthesize all partial analyses into one coherent map
  const reducePrompt = `Dưới đây là kết quả phân tích của ${partialAnalyses.length} phần từ cùng một bộ tài liệu môn "${projectInfo.subject}".
Hãy tổng hợp thành MỘT bản phân tích thống nhất: gộp các chương trùng lặp, sắp xếp thứ tự kiến thức từ nền tảng đến nâng cao, cập nhật prerequisites giữa các chủ đề và giữ nguyên toàn bộ source_chunk_ids hợp lệ.

Dữ liệu các phần:
${JSON.stringify(partialAnalyses)}

Trả về JSON theo đúng cấu trúc DocumentAnalysis (overview, total_estimated_hours, chapters, topics, core_priorities).`;

  return generateJSON<DocumentAnalysis>(userId, systemPrompt, reducePrompt, analysisSchema);
}

/**
 * Step 4: Build personalized study roadmap based on analysis + real available dates.
 */
export async function generateStudyPlanFromAnalysis(
  userId: string,
  analysis: DocumentAnalysis,
  projectInfo: {
    subject: string;
    knowledge_level: string;
    hours_per_day: number;
    deadline: string;
  },
  availableDates: string[],
  options?: {
    isReschedule?: boolean;
    completedTopics?: string[];
    weakTopics?: string[];
    customInstruction?: string;
  }
): Promise<GeneratedStudyPlan> {
  const totalAvailableHours = Number(
    (availableDates.length * projectInfo.hours_per_day).toFixed(1)
  );
  const estimatedNeeded = analysis.total_estimated_hours || 10;

  const systemPrompt = `Bạn là AI Study Planner – chuyên gia lập kế hoạch học tập tối ưu theo deadline.
NGUYÊN TẮC BẮT BUỘC:
1. Sử dụng ĐÚNG danh sách ngày học khả dụng (availableDates) được cung cấp theo đúng thứ tự. Số ngày trong mảng "days" KHÔNG vượt quá số ngày khả dụng.
2. KHÔNG chia đều máy móc. Cân đối khối lượng mỗi ngày phù hợp với hours_per_day (${projectInfo.hours_per_day} giờ/ngày) dựa trên độ khó và độ dài chủ đề.
3. Học kiến thức nền tảng (basic) trước kiến thức trung bình (intermediate) và nâng cao (advanced), tôn trọng prerequisites.
4. Nếu có từ 4 ngày trở lên: chèn xen kẽ buổi ôn tập ("review") và dành 1-2 ngày cuối trước deadline cho kiểm tra tổng hợp ("exam") và tổng ôn ("final_review").
5. Nếu tổng thời gian khả dụng (${totalAvailableHours} giờ) NHỎ HƠN tổng thời gian cần thiết (${estimatedNeeded} giờ):
   - Đặt feasibility_status là "insufficient" hoặc "tight".
   - Giải thích rõ ràng trong feasibility_note và ưu tiên xếp các chủ đề priority "high" lên trước, gom gọn các phần ít quan trọng hơn.
6. MỖI ngày học PHẢI mang theo mảng source_chunk_ids lấy từ các chủ đề tương ứng trong bản phân tích để bài học sau này bám sát tài liệu gốc.
7. Trả về JSON thuần bằng tiếng Việt.`;

  const extraContext = [
    options?.isReschedule
      ? `ĐÂY LÀ YÊU CẦU ĐIỀU CHỈNH LẠI LỘ TRÌNH cho các ngày còn lại. Các chủ đề ĐÃ HOÀN THÀNH (không cần học mới lại, chỉ ôn nếu yếu): ${JSON.stringify(
          options.completedTopics || []
        )}.`
      : "",
    options?.weakTopics?.length
      ? `Các chủ đề người học CÒN YẾU (cần ưu tiên chèn ôn tập): ${JSON.stringify(
          options.weakTopics
        )}.`
      : "",
    options?.customInstruction
      ? `Yêu cầu bổ sung từ người học: ${options.customInstruction}`
      : "",
  ]
    .filter(Boolean)
    .join("\n");

  const userPrompt = `Thông tin học tập:
- Môn học: ${projectInfo.subject}
- Trình độ hiện tại: ${projectInfo.knowledge_level}
- Số giờ học mỗi ngày: ${projectInfo.hours_per_day} giờ
- Deadline: ${projectInfo.deadline}
- Số ngày học khả dụng: ${availableDates.length} ngày (tổng ${totalAvailableHours} giờ)
- Danh sách ngày học khả dụng (YYYY-MM-DD): ${JSON.stringify(availableDates)}
${extraContext}

Kết quả phân tích tài liệu:
${JSON.stringify(analysis)}

Hãy trả về JSON với cấu trúc chính xác sau:
{
  "feasibility_status": "comfortable | feasible | tight | insufficient",
  "feasibility_note": "Đánh giá rõ ràng về mức độ khả thi so với deadline và khuyến nghị cụ thể cho người học",
  "summary": "Tóm tắt chiến lược học tập của lộ trình này",
  "total_estimated_hours": 14.5,
  "days": [
    {
      "day_number": 1,
      "study_date": "${availableDates[0] || ""}",
      "title": "Chương 1 – Kiến thức nền tảng",
      "day_type": "learning | review | exam | final_review",
      "topics": ["Chủ đề 1", "Chủ đề 2"],
      "objectives": ["Mục tiêu cụ thể 1", "Mục tiêu cụ thể 2"],
      "estimated_hours": ${projectInfo.hours_per_day},
      "difficulty": "basic | intermediate | advanced",
      "priority": "high | medium | low",
      "source_chunk_ids": ["chunk_id_1", "chunk_id_2"]
    }
  ]
}`;

  const plan = await generateJSON<GeneratedStudyPlan>(
    userId,
    systemPrompt,
    userPrompt,
    studyPlanSchema
  );

  // Guarantee dates and day_number match availableDates safely
  const sanitizedDays = (plan.days || []).slice(0, availableDates.length).map((d, idx) => ({
    ...d,
    day_number: idx + 1,
    study_date: availableDates[idx] || d.study_date,
    day_type: (["learning", "review", "exam", "final_review"].includes(d.day_type)
      ? d.day_type
      : "learning") as GeneratedStudyDay["day_type"],
    difficulty: (["basic", "intermediate", "advanced"].includes(d.difficulty)
      ? d.difficulty
      : "intermediate") as GeneratedStudyDay["difficulty"],
    priority: (["high", "medium", "low"].includes(d.priority)
      ? d.priority
      : "medium") as GeneratedStudyDay["priority"],
    topics: Array.isArray(d.topics) ? d.topics : [],
    objectives: Array.isArray(d.objectives) ? d.objectives : [],
    source_chunk_ids: Array.isArray(d.source_chunk_ids) ? d.source_chunk_ids : [],
    estimated_hours: Number(d.estimated_hours) || projectInfo.hours_per_day,
  }));

  return {
    ...plan,
    days: sanitizedDays,
  };
}

/**
 * Step 6: Generate grounded lesson content from source chunks.
 */
export async function generateLessonContent(
  userId: string,
  studyDay: {
    title: string;
    day_type: string;
    topics: string[];
    objectives: string[];
    difficulty: string;
  },
  relevantChunks: DocumentChunkRecord[],
  projectInfo: {
    subject: string;
    knowledge_level: string;
  }
): Promise<GeneratedLesson> {
  const systemPrompt = `Bạn là một giảng viên xuất sắc đang biên soạn bài học trực tiếp từ tài liệu gốc của sinh viên.
NGUYÊN TẮC BẮT BUỘC:
1. Toàn bộ nội dung chính (key_points, detailed_sections, key_concepts, takeaways, summary) PHẢI dựa trực tiếp vào NỘI DUNG TÀI LIỆU GỐC được cung cấp.
2. KHÔNG tự ý bịa đặt kiến thức không có căn cứ. KHÔNG copy nguyên văn cứng nhắc — hãy diễn giải mạch lạc, dễ hiểu, có cấu trúc.
3. Nếu cần bổ sung kiến thức giải thích bên ngoài để người học dễ hình dung hơn, PHẢI tách riêng vào mảng "external_notes" để phân biệt rõ ràng với tài liệu gốc.
4. Trình bày bằng tiếng Việt chuẩn mực, phù hợp với trình độ ${projectInfo.knowledge_level}.
5. Trả về JSON thuần theo đúng cấu trúc.`;

  const userPrompt = `Môn học: ${projectInfo.subject}
Tên buổi học: ${studyDay.title} (Loại: ${studyDay.day_type}, Độ khó: ${studyDay.difficulty})
Các chủ đề cần bao phủ: ${JSON.stringify(studyDay.topics)}
Mục tiêu dự kiến: ${JSON.stringify(studyDay.objectives)}

NỘI DUNG TÀI LIỆU GỐC LIÊN QUAN:
${formatChunksForPrompt(relevantChunks)}

Hãy trả về JSON với cấu trúc chính xác sau:
{
  "title": "${studyDay.title}",
  "objectives": ["Mục tiêu cần đạt 1", "Mục tiêu cần đạt 2"],
  "key_points": ["Kiến thức trọng tâm 1", "Kiến thức trọng tâm 2"],
  "detailed_sections": [
    {
      "heading": "Tiêu đề mục nội dung",
      "content": "Giải thích chi tiết, rõ ràng, có cấu trúc dựa trên tài liệu gốc",
      "source_basis": "Tên phần/chương trong tài liệu gốc làm căn cứ"
    }
  ],
  "key_concepts": [
    { "term": "Tên khái niệm", "definition": "Định nghĩa chính xác theo tài liệu" }
  ],
  "examples": [
    { "title": "Ví dụ minh họa", "description": "Mô tả ví dụ giúp hiểu sâu kiến thức" }
  ],
  "takeaways": ["Điểm cần ghi nhớ 1", "Điểm cần ghi nhớ 2"],
  "summary": "Đoạn tóm tắt ngắn gọn cuối bài học",
  "external_notes": [
    { "topic": "Ghi chú giải thích bổ sung (ngoài tài liệu gốc)", "explanation": "Giải thích mở rộng nếu cần thiết, hoặc để mảng rỗng [] nếu tài liệu đã đủ rõ" }
  ]
}`;

  return generateJSON<GeneratedLesson>(userId, systemPrompt, userPrompt, lessonSchema);
}

/**
 * Bonus feature: Q&A Tutor grounded in uploaded document chunks.
 */
export async function answerDocumentQuestion(
  userId: string,
  question: string,
  relevantChunks: DocumentChunkRecord[],
  lessonTitle: string,
  subject: string
): Promise<string> {
  const systemPrompt = `Bạn là trợ lý học tập AI cho môn "${subject}".
Hãy trả lời câu hỏi của người học dựa trên TÀI LIỆU GỐC được cung cấp.
- Ưu tiên trích dẫn chính xác kiến thức từ tài liệu.
- Nếu cần bổ sung kiến thức bên ngoài tài liệu để giải thích dễ hiểu hơn, hãy ghi chú rõ ràng "[Giải thích bổ sung ngoài tài liệu]".
- Nếu tài liệu không đề cập đến thông tin đó, hãy nói thẳng và không bịa đặt.
- Trả lời ngắn gọn, súc tích, dễ hiểu bằng tiếng Việt.`;

  const userPrompt = `Bài học hiện tại: ${lessonTitle}

Tài liệu tham chiếu:
${formatChunksForPrompt(relevantChunks.slice(0, 6))}

Câu hỏi của người học:
${question}`;

  return generateText(userId, systemPrompt, userPrompt);
}

/**
 * Step 7: Generate Quiz (MCQ, True/False, Short Answer, Fill in the Blank) from lesson or full project.
 */
export async function generateQuizContent(
  userId: string,
  contextTitle: string,
  sourceContent: string,
  quizType: "lesson" | "comprehensive",
  questionCount: number
): Promise<GeneratedQuiz> {
  const systemPrompt = `Bạn là chuyên gia ra đề kiểm tra đánh giá kiến thức.
NGUYÊN TẮC BẮT BUỘC:
1. Mọi câu hỏi PHẢI dựa trực tiếp trên nội dung bài học / tài liệu được cung cấp. Không hỏi kiến thức ngoài lề.
2. Bao gồm ĐA DẠNG cả 4 loại câu hỏi:
   - "multiple_choice": 4 phương án rõ ràng trong "options", "correct_answer" khớp chính xác 1 phương án trong "options".
   - "true_false": "options" là ["Đúng", "Sai"], "correct_answer" là "Đúng" hoặc "Sai".
   - "fill_blank": câu hỏi có chỗ trống "____", "options" là [], "correct_answer" là từ/cụm từ ngắn cần điền.
   - "short_answer": câu hỏi yêu cầu trả lời ngắn gọn (1-2 câu), "options" là [], "correct_answer" là đáp án chuẩn ngắn gọn.
3. Phân bổ nhiều mức độ: "easy", "medium", "hard".
4. Mỗi câu hỏi PHẢI có "topic_tag" (tên chủ đề/khái niệm) và "explanation" (giải thích chi tiết vì sao đúng).
5. Trả về JSON thuần bằng tiếng Việt.`;

  const userPrompt = `Hãy tạo bài kiểm tra ${
    quizType === "comprehensive" ? "TỔNG HỢP TOÀN BỘ TÀI LIỆU" : "SAU BÀI HỌC"
  } cho: "${contextTitle}".
Số lượng câu hỏi: đúng ${questionCount} câu.

NỘI DUNG CĂN CỨ:
${sourceContent.slice(0, 28000)}

Trả về JSON theo đúng cấu trúc:
{
  "title": "Kiểm tra: ${contextTitle}",
  "questions": [
    {
      "question_type": "multiple_choice | true_false | short_answer | fill_blank",
      "difficulty": "easy | medium | hard",
      "topic_tag": "Tên chủ đề ngắn",
      "question_text": "Nội dung câu hỏi",
      "options": ["Phương án A", "Phương án B", "Phương án C", "Phương án D"],
      "correct_answer": "Đáp án đúng",
      "explanation": "Giải thích chi tiết dựa trên bài học"
    }
  ]
}`;

  return generateJSON<GeneratedQuiz>(userId, systemPrompt, userPrompt, quizSchema);
}

/**
 * Semantic grading for short_answer / fill_blank questions via AI when exact string match fails.
 */
export async function gradeOpenEndedAnswers(
  userId: string,
  items: Array<{
    question_id: string;
    question_text: string;
    correct_answer: string;
    user_answer: string;
  }>
): Promise<Record<string, { is_correct: boolean; feedback: string }>> {
  if (items.length === 0) return {};

  const systemPrompt = `Bạn là giám khảo chấm bài công tâm.
So sánh câu trả lời của học viên với đáp án chuẩn về mặt Ý NGHĨA (không cần khớp từng ký tự).
Chấp nhận câu trả lời đúng ý cốt lõi, từ đồng nghĩa, hoặc viết tắt phổ biến.
Trả về JSON thuần dạng object map theo question_id.`;

  const userPrompt = `Hãy chấm các câu trả lời sau:
${JSON.stringify(items)}

Trả về JSON có dạng:
{
  "results": {
    "<question_id>": { "is_correct": true, "feedback": "Nhận xét ngắn gọn 1 câu" }
  }
}`;

  const parsed = await generateJSON<{
    results: Record<string, { is_correct: boolean; feedback: string }>;
  }>(userId, systemPrompt, userPrompt, gradingSchema);

  return parsed.results || {};
}
