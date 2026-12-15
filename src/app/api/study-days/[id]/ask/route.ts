import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { AIConfigError, AIRequestError } from "@/lib/ai/client";
import {
  answerDocumentQuestion,
  type DocumentChunkRecord,
} from "@/lib/ai/study-engine";
import { safeJsonParse } from "@/lib/utils";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }

  const { id: studyDayId } = await context.params;
  const body = await request.json();
  const question = String(body.question || "").trim();

  if (!question) {
    return NextResponse.json({ error: "Vui lòng nhập câu hỏi" }, { status: 400 });
  }

  const db = getDb();
  const day = await db
    .prepare(
      `SELECT d.*, p.subject
       FROM study_days d
       JOIN study_projects p ON p.id = d.project_id
       WHERE d.id = ? AND p.user_id = ?`
    )
    .get(studyDayId, user.id) as Record<string, unknown> | undefined;

  if (!day) {
    return NextResponse.json({ error: "Không tìm thấy buổi học" }, { status: 404 });
  }

  try {
    const chunkIds = safeJsonParse<string[]>(
      day.source_chunk_ids_json as string,
      []
    );
    let chunks: DocumentChunkRecord[] = [];
    if (chunkIds.length > 0) {
      const placeholders = chunkIds.map(() => "?").join(",");
      chunks = await db
        .prepare(
          `SELECT id, document_id, chunk_index, section_title, content, token_estimate
           FROM document_chunks WHERE project_id = ? AND id IN (${placeholders})`
        )
        .all(day.project_id as string, ...chunkIds) as unknown as DocumentChunkRecord[];
    }
    if (chunks.length === 0) {
      chunks = await db
        .prepare(
          `SELECT id, document_id, chunk_index, section_title, content, token_estimate
           FROM document_chunks WHERE project_id = ? LIMIT 4`
        )
        .all(day.project_id as string) as unknown as DocumentChunkRecord[];
    }

    const answer = await answerDocumentQuestion(
      user.id,
      question,
      chunks,
      day.title as string,
      day.subject as string
    );

    return NextResponse.json({ answer });
  } catch (err) {
    if (err instanceof AIConfigError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    if (err instanceof AIRequestError) {
      return NextResponse.json({ error: err.message }, { status: 502 });
    }
    return NextResponse.json(
      { error: "Không thể trả lời câu hỏi lúc này" },
      { status: 500 }
    );
  }
}
