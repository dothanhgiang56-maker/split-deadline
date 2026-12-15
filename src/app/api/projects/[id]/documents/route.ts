import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getDb, withTransaction } from "@/lib/db";
import { generateId } from "@/lib/crypto";
import { parseDocumentBuffer } from "@/lib/document-parser";

const MAX_FILE_SIZE = 20 * 1024 * 1024;

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }

  const { id: projectId } = await context.params;
  const db = getDb();

  const project = await db
    .prepare("SELECT id FROM study_projects WHERE id = ? AND user_id = ?")
    .get(projectId, user.id);

  if (!project) {
    return NextResponse.json({ error: "Không tìm thấy dự án" }, { status: 404 });
  }

  try {
    const formData = await request.formData();
    const files = formData.getAll("files");

    if (files.length === 0 || files.some((file) => !(file instanceof File))) {
      return NextResponse.json(
        { error: "Vui lòng chọn ít nhất một tài liệu để tải lên" },
        { status: 400 }
      );
    }

    const uploadDir = path.resolve(process.cwd(), "storage", "uploads", projectId);
    if (db.driver === "sqlite" && !fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }

    const uploadedResults = [];

    for (const file of files) {
      if (!(file instanceof File)) continue;
      if (file.size > MAX_FILE_SIZE) {
        uploadedResults.push({
          original_name: file.name,
          status: "error",
          error_message: `Tệp vượt quá giới hạn ${MAX_FILE_SIZE / 1024 / 1024}MB`,
        });
        continue;
      }

      const docId = generateId();
      const safeName = `${docId}-${file.name.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
      const storagePath = db.driver === "sqlite" ? path.join(uploadDir, safeName) : "";
      const arrayBuffer = await file.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);

      if (storagePath) fs.writeFileSync(storagePath, buffer);

      try {
        const parsed = await parseDocumentBuffer(buffer, file.name, file.type);

        await withTransaction(async () => {
          await db.prepare(
            `INSERT INTO documents (
              id, project_id, user_id, filename, original_name, mime_type,
              file_size, storage_path, file_data, status, extracted_text, structure_json,
              page_count, word_count
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'parsed', ?, ?, ?, ?)`
          ).run(
            docId,
            projectId,
            user.id,
            safeName,
            file.name,
            file.type || "application/octet-stream",
            file.size,
            storagePath,
            buffer,
            parsed.fullText,
            JSON.stringify(
              parsed.sections.map((s) => ({ title: s.title, level: s.level }))
            ),
            parsed.pageCount,
            parsed.wordCount
          );

          const insertChunk = db.prepare(
            `INSERT INTO document_chunks (
              id, document_id, project_id, chunk_index, section_title,
              content, token_estimate, metadata_json
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
          );

          for (const chunk of parsed.chunks) {
            await insertChunk.run(
              generateId(),
              docId,
              projectId,
              chunk.chunkIndex,
              chunk.sectionTitle,
              chunk.content,
              chunk.tokenEstimate,
              JSON.stringify(chunk.metadata)
            );
          }
          await db.prepare("UPDATE study_projects SET analysis_json = NULL, updated_at = datetime('now') WHERE id = ?").run(projectId);
        });

        uploadedResults.push({
          id: docId,
          original_name: file.name,
          file_size: file.size,
          status: "parsed",
          page_count: parsed.pageCount,
          word_count: parsed.wordCount,
          chunk_count: parsed.chunks.length,
        });
      } catch (parseErr) {
        const msg =
          parseErr instanceof Error
            ? parseErr.message
            : "Không thể đọc nội dung tệp";

        await db.prepare(
          `INSERT INTO documents (
            id, project_id, user_id, filename, original_name, mime_type,
            file_size, storage_path, file_data, status, error_message
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'error', ?)`
        ).run(
          docId,
          projectId,
          user.id,
          safeName,
          file.name,
          file.type || "application/octet-stream",
          file.size,
          storagePath,
          buffer,
          msg
        );

        uploadedResults.push({
          id: docId,
          original_name: file.name,
          file_size: file.size,
          status: "error",
          error_message: msg,
        });
      }
    }

    return NextResponse.json({ documents: uploadedResults });
  } catch (err) {
    console.error("Upload error:", err);
    return NextResponse.json(
      { error: "Lỗi máy chủ khi xử lý tệp tải lên" },
      { status: 500 }
    );
  }
}
