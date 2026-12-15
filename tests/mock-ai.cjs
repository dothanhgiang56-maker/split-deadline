// Used only by the isolated HTTP smoke test. Never calls an external AI service.
const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  if (!String(input).startsWith("https://generativelanguage.googleapis.com/")) {
    return realFetch(input, init);
  }
  const prompt = JSON.parse(init.body).contents[0].parts[0].text;
  let response = "OK";
  if (prompt.includes('"overview"')) {
    response = {
      overview: "Nội dung kiểm thử", total_estimated_hours: 1,
      chapters: [{ name: "Chương 1", description: "Nội dung", difficulty: "basic" }],
      topics: [{ id: "t1", chapter: "Chương 1", title: "Kiến thức", summary: "Tóm tắt", difficulty: "basic", priority: "high", estimated_hours: 1, prerequisites: [], key_concepts: [], source_chunk_ids: [] }],
      core_priorities: ["Kiến thức"],
    };
  }
  // The plan prompt also embeds overview in its input analysis.
  if (prompt.includes('"feasibility_status"')) {
    response = {
      feasibility_status: "feasible", feasibility_note: "Phù hợp", summary: "Kế hoạch", total_estimated_hours: 1,
      days: prompt.includes("[TEST_INVALID_PLAN]") ? [] : [{
        day_number: 1, study_date: "2000-01-01", title: "Buổi học", day_type: "learning", topics: ["Kiến thức"], objectives: ["Hiểu bài"],
        estimated_hours: 1, difficulty: "basic", priority: "high", source_chunk_ids: [],
      }],
    };
  }
  if (prompt.includes('"detailed_sections"') && !prompt.includes('"questions"')) {
    response = { title: "Bài học", objectives: [], key_points: ["Kiến thức"], detailed_sections: [{ heading: "Mục 1", content: "Nội dung", source_basis: "Tài liệu" }], key_concepts: [], examples: [], takeaways: [], summary: "Tóm tắt", external_notes: [] };
  }
  if (prompt.includes('"questions"')) {
    response = { title: "Quiz", questions: Array.from({ length: 5 }, (_, i) => ({ question_type: "multiple_choice", difficulty: "easy", topic_tag: "Chủ đề", question_text: `Câu ${i + 1}`, options: ["A", "B", "C", "D"], correct_answer: "A", explanation: "A đúng" })) };
  }
  return Response.json({ candidates: [{ content: { parts: [{ text: typeof response === "string" ? response : JSON.stringify(response) }] } }] });
};
