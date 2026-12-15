import mammoth from "mammoth";
import JSZip from "jszip";
import { extractText } from "unpdf";
import { estimateTokens } from "@/lib/utils";

export interface ParsedSection {
  title: string;
  level: number;
  content: string;
  sourceRef?: string;
}

export interface ParsedDocumentResult {
  fullText: string;
  sections: ParsedSection[];
  pageCount: number;
  wordCount: number;
  chunks: Array<{
    chunkIndex: number;
    sectionTitle: string;
    content: string;
    tokenEstimate: number;
    metadata: Record<string, unknown>;
  }>;
}

const HEADING_PATTERNS = [
  /^(#{1,4})\s+(.+)$/,
  /^((?:CHƯƠNG|Chương|CHAPTER|Chapter|PHẦN|Phần|PART|Part|BÀI|Bài|UNIT|Unit|MODULE|Module)\s+[\dIVXLCDM]+(?:[.:–\-\s].*)?)$/,
  /^([IVXLCDM]+\.\s+[A-ZÀ-Ỹ].{2,100})$/,
  /^(\d+(?:\.\d+){0,2}\.?\s+[A-ZÀ-Ỹa-zà-ỹ].{2,100})$/,
];

function isLikelyHeading(line: string): { isHeading: boolean; level: number; title: string } {
  const trimmed = line.trim();
  if (!trimmed || trimmed.length > 130) {
    return { isHeading: false, level: 0, title: "" };
  }

  for (let i = 0; i < HEADING_PATTERNS.length; i++) {
    const match = trimmed.match(HEADING_PATTERNS[i]);
    if (match) {
      if (i === 0) {
        return { isHeading: true, level: match[1].length, title: match[2].trim() };
      }
      return { isHeading: true, level: i === 1 ? 1 : 2, title: trimmed };
    }
  }

  // Short ALL-CAPS line (e.g. "TỔNG QUAN VỀ HỌC MÁY")
  if (
    trimmed.length >= 4 &&
    trimmed.length <= 85 &&
    trimmed === trimmed.toUpperCase() &&
    /[A-ZÀ-Ỹ]/.test(trimmed) &&
    !/^\d+$/.test(trimmed)
  ) {
    return { isHeading: true, level: 1, title: trimmed };
  }

  return { isHeading: false, level: 0, title: "" };
}

function splitTextIntoSections(text: string, defaultTitle: string): ParsedSection[] {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const sections: ParsedSection[] = [];
  let currentTitle = defaultTitle;
  let currentLevel = 1;
  let buffer: string[] = [];

  const flush = () => {
    const content = buffer.join("\n").trim();
    if (content.length > 0) {
      sections.push({
        title: currentTitle,
        level: currentLevel,
        content,
      });
    }
    buffer = [];
  };

  for (const line of lines) {
    const heading = isLikelyHeading(line);
    if (heading.isHeading) {
      flush();
      currentTitle = heading.title;
      currentLevel = heading.level;
      buffer.push(heading.title);
    } else {
      buffer.push(line);
    }
  }
  flush();

  if (sections.length === 0 && text.trim()) {
    sections.push({
      title: defaultTitle,
      level: 1,
      content: text.trim(),
    });
  }

  return sections;
}

async function parsePdf(buffer: Buffer, fileName: string): Promise<{
  fullText: string;
  sections: ParsedSection[];
  pageCount: number;
}> {
  const uint8 = new Uint8Array(buffer);
  const result = await extractText(uint8, { mergePages: false });
  const pages = Array.isArray(result.text) ? result.text : [String(result.text || "")];
  const cleanedPages = pages.map((p, idx) =>
    p.trim() ? `[Trang ${idx + 1}]\n${p.trim()}` : ""
  ).filter(Boolean);

  const fullText = cleanedPages.join("\n\n");
  const sections = splitTextIntoSections(fullText, fileName.replace(/\.[^.]+$/, ""));
  return {
    fullText,
    sections,
    pageCount: result.totalPages || pages.length,
  };
}

async function parseDocx(buffer: Buffer, fileName: string): Promise<{
  fullText: string;
  sections: ParsedSection[];
  pageCount: number;
}> {
  const [rawResult, htmlResult] = await Promise.all([
    mammoth.extractRawText({ buffer }),
    mammoth.convertToHtml({ buffer }),
  ]);

  const fullText = rawResult.value.trim();

  // Extract structure from HTML headings if present
  const html = htmlResult.value;
  const headingRegex = /<h([1-4])[^>]*>(.*?)<\/h\1>/gi;
  const hasHtmlHeadings = headingRegex.test(html);

  let sections: ParsedSection[] = [];
  if (hasHtmlHeadings) {
    const parts = html.split(/(?=<h[1-4][^>]*>)/i);
    for (const part of parts) {
      const hMatch = part.match(/^<h([1-4])[^>]*>(.*?)<\/h\1>([\s\S]*)$/i);
      const stripTags = (s: string) =>
        s
          .replace(/<br\s*\/?>/gi, "\n")
          .replace(/<\/p>|<\/li>|<\/div>/gi, "\n")
          .replace(/<[^>]+>/g, " ")
          .replace(/&nbsp;/g, " ")
          .replace(/&amp;/g, "&")
          .replace(/&lt;/g, "<")
          .replace(/&gt;/g, ">")
          .replace(/[ \t]+/g, " ")
          .replace(/\n{3,}/g, "\n\n")
          .trim();

      if (hMatch) {
        const title = stripTags(hMatch[2]);
        const content = stripTags(hMatch[3]);
        if (title || content) {
          sections.push({
            title: title || "Nội dung",
            level: Number(hMatch[1]),
            content: content || title,
          });
        }
      } else {
        const content = stripTags(part);
        if (content) {
          sections.push({
            title: fileName.replace(/\.[^.]+$/, ""),
            level: 1,
            content,
          });
        }
      }
    }
  }

  if (sections.length === 0) {
    sections = splitTextIntoSections(fullText, fileName.replace(/\.[^.]+$/, ""));
  }

  const wordCount = fullText.split(/\s+/).filter(Boolean).length;
  return {
    fullText,
    sections,
    pageCount: Math.max(1, Math.ceil(wordCount / 350)),
  };
}

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

async function parsePptx(buffer: Buffer): Promise<{
  fullText: string;
  sections: ParsedSection[];
  pageCount: number;
}> {
  const zip = await JSZip.loadAsync(buffer);
  const slideFiles = Object.keys(zip.files)
    .filter((name) => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
    .sort((a, b) => {
      const numA = Number(a.match(/slide(\d+)\.xml/i)?.[1] || 0);
      const numB = Number(b.match(/slide(\d+)\.xml/i)?.[1] || 0);
      return numA - numB;
    });

  const sections: ParsedSection[] = [];
  const fullParts: string[] = [];

  for (let i = 0; i < slideFiles.length; i++) {
    const xml = await zip.files[slideFiles[i]].async("string");
    // Extract paragraphs <a:p> ... </a:p> and text runs <a:t>...</a:t>
    const paragraphs: string[] = [];
    const pMatches = xml.matchAll(/<a:p\b[^>]*>([\s\S]*?)<\/a:p>/gi);
    for (const pm of pMatches) {
      const texts: string[] = [];
      const tMatches = pm[1].matchAll(/<a:t\b[^>]*>([\s\S]*?)<\/a:t>/gi);
      for (const tm of tMatches) {
        const cleaned = decodeXmlEntities(tm[1]).trim();
        if (cleaned) texts.push(cleaned);
      }
      if (texts.length > 0) {
        paragraphs.push(texts.join(" "));
      }
    }

    const slideText = paragraphs.join("\n").trim();
    if (!slideText) continue;

    const firstLine = paragraphs[0] || `Slide ${i + 1}`;
    const slideTitle =
      firstLine.length <= 100 ? `Slide ${i + 1}: ${firstLine}` : `Slide ${i + 1}`;

    sections.push({
      title: slideTitle,
      level: 1,
      content: slideText,
      sourceRef: `Slide ${i + 1}`,
    });
    fullParts.push(`[${slideTitle}]\n${slideText}`);
  }

  return {
    fullText: fullParts.join("\n\n"),
    sections,
    pageCount: slideFiles.length,
  };
}

function parseTxt(buffer: Buffer, fileName: string): {
  fullText: string;
  sections: ParsedSection[];
  pageCount: number;
} {
  const fullText = buffer.toString("utf8").trim();
  const sections = splitTextIntoSections(fullText, fileName.replace(/\.[^.]+$/, ""));
  const wordCount = fullText.split(/\s+/).filter(Boolean).length;
  return {
    fullText,
    sections,
    pageCount: Math.max(1, Math.ceil(wordCount / 350)),
  };
}

/**
 * Splits sections into LLM-friendly chunks while preserving section headers and context overlap.
 */
function buildChunks(
  sections: ParsedSection[],
  fileName: string,
  maxCharsPerChunk = 10000,
  overlapChars = 400
): ParsedDocumentResult["chunks"] {
  const chunks: ParsedDocumentResult["chunks"] = [];
  let chunkIndex = 0;

  let currentBatchTitle = "";
  let currentBatchParts: string[] = [];
  let currentBatchLen = 0;

  const flushBatch = () => {
    if (currentBatchParts.length === 0) return;
    const content = currentBatchParts.join("\n\n").trim();
    if (!content) return;
    chunks.push({
      chunkIndex: chunkIndex++,
      sectionTitle: currentBatchTitle || fileName,
      content,
      tokenEstimate: estimateTokens(content),
      metadata: { sourceFile: fileName },
    });
    currentBatchTitle = "";
    currentBatchParts = [];
    currentBatchLen = 0;
  };

  for (const sec of sections) {
    const formatted = `## ${sec.title}\n${sec.content}`;

    if (formatted.length > maxCharsPerChunk) {
      // Flush any accumulated smaller sections first
      flushBatch();

      // Bound every chunk, including a single paragraph longer than the limit.
      let partIdx = 1;
      let offset = 0;
      while (offset < sec.content.length) {
        const label = `${sec.title} (Phần ${partIdx})`;
        const header = `## ${label}\n`;
        const budget = maxCharsPerChunk - header.length;
        let end = Math.min(offset + budget, sec.content.length);
        if (end < sec.content.length) {
          const boundary = Math.max(sec.content.lastIndexOf("\n", end), sec.content.lastIndexOf(" ", end));
          if (boundary > offset + budget * 0.6) end = boundary;
        }
        const chunkText = header + sec.content.slice(offset, end).trim();
        chunks.push({
          chunkIndex: chunkIndex++,
          sectionTitle: label,
          content: chunkText,
          tokenEstimate: estimateTokens(chunkText),
          metadata: { sourceFile: fileName, part: partIdx },
        });
        if (end === sec.content.length) break;
        offset = Math.max(offset + 1, end - overlapChars);
        partIdx++;
      }
      continue;
    }

    if (currentBatchLen + formatted.length + 2 > maxCharsPerChunk && currentBatchParts.length > 0) {
      flushBatch();
    }

    if (!currentBatchTitle) {
      currentBatchTitle = sec.title;
    }
    currentBatchParts.push(formatted);
    currentBatchLen += formatted.length + 2;
  }

  flushBatch();
  return chunks;
}

export async function parseDocumentBuffer(
  buffer: Buffer,
  originalName: string,
  mimeType: string
): Promise<ParsedDocumentResult> {
  const ext = originalName.split(".").pop()?.toLowerCase() || "";

  let parsed: { fullText: string; sections: ParsedSection[]; pageCount: number };

  if (ext === "pdf" || mimeType === "application/pdf") {
    parsed = await parsePdf(buffer, originalName);
  } else if (
    ext === "docx" ||
    mimeType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
  ) {
    parsed = await parseDocx(buffer, originalName);
  } else if (
    ext === "pptx" ||
    mimeType === "application/vnd.openxmlformats-officedocument.presentationml.presentation"
  ) {
    parsed = await parsePptx(buffer);
  } else if (ext === "txt" || ext === "md" || mimeType.startsWith("text/")) {
    parsed = parseTxt(buffer, originalName);
  } else {
    throw new Error(
      `Định dạng tệp "${originalName}" không được hỗ trợ. Vui lòng dùng PDF, DOCX, PPTX hoặc TXT.`
    );
  }

  if (!parsed.fullText || parsed.fullText.trim().length < 20) {
    throw new Error(
      `Không thể trích xuất đủ nội dung văn bản từ "${originalName}". Nếu là PDF scan dạng ảnh, vui lòng chuyển sang PDF có text hoặc DOCX/TXT.`
    );
  }

  const wordCount = parsed.fullText.split(/\s+/).filter(Boolean).length;
  const chunks = buildChunks(parsed.sections, originalName);

  return {
    fullText: parsed.fullText,
    sections: parsed.sections,
    pageCount: parsed.pageCount,
    wordCount,
    chunks,
  };
}
