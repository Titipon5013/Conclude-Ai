import { extractText } from "@/lib/ocr-client";
import { summarizeDocument } from "@/lib/llm-client";
import { errorResponse, ServiceError } from "@/lib/http";
import {
  getAccessToken,
  getAuthenticatedUserId,
  insertRow,
} from "@/lib/supabase/server";
import type {
  AnalysisDraft,
  ApiError,
  UploadResponse,
} from "@/types/conclude";
import { isSavedDocument } from "@/types/conclude";

const MIME_TYPES: Record<string, string> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  md: "text/markdown",
  txt: "text/plain",
};

function failure(error: unknown): Response {
  if (error instanceof ServiceError) {
    const body: ApiError = {
      code: error.code,
      message: error.message,
      ...(error.details ? { details: error.details } : {}),
    };
    return errorResponse(body, error.status);
  }
  return errorResponse(
    { code: "INTERNAL_ERROR", message: "The document could not be processed." },
    500,
  );
}

function configuredMaxSize(): number {
  const configured = Number(process.env.MAX_UPLOAD_MB);
  const megabytes = Number.isFinite(configured) && configured > 0 ? configured : 20;
  return megabytes * 1024 * 1024;
}

export async function POST(request: Request): Promise<Response> {
  const maximumSize = configuredMaxSize();
  const contentLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > maximumSize + 64_000) {
    return errorResponse(
      { code: "FILE_TOO_LARGE", message: "The uploaded file exceeds the size limit." },
      413,
    );
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return errorResponse(
      { code: "BAD_REQUEST", message: "A valid multipart file upload is required." },
      400,
    );
  }

  const file = formData.get("file");
  const categoryId = formData.get("categoryId");
  if (!(file instanceof File) || typeof categoryId !== "string" || !categoryId.trim()) {
    return errorResponse(
      { code: "BAD_REQUEST", message: "A file and category are required." },
      400,
    );
  }

  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
  const expectedType = MIME_TYPES[extension];
  if (!expectedType) {
    return errorResponse(
      { code: "UNSUPPORTED_FILE", message: "Choose a PDF, DOCX, Markdown, or TXT file." },
      415,
    );
  }
  if (file.size === 0) {
    return errorResponse(
      { code: "BAD_REQUEST", message: "The selected file is empty." },
      400,
    );
  }
  if (file.size > maximumSize) {
    return errorResponse(
      { code: "FILE_TOO_LARGE", message: "The uploaded file exceeds the size limit." },
      413,
    );
  }
  if (file.type && file.type !== expectedType && file.type !== "application/octet-stream") {
    return errorResponse(
      { code: "BAD_REQUEST", message: "The file type does not match its extension." },
      400,
    );
  }
  if (categoryId.length > 128) {
    return errorResponse(
      { code: "BAD_REQUEST", message: "The selected category is invalid." },
      400,
    );
  }

  try {
    const accessToken = getAccessToken(request);
    const userId = await getAuthenticatedUserId(accessToken);
    const extractedText = await extractText(file);
    if (extractedText.length > 200_000) {
      throw new ServiceError(
        "OCR_UNAVAILABLE",
        "The extracted document is too long to analyze.",
        413,
      );
    }

    const analysis: AnalysisDraft = await summarizeDocument(extractedText);
    const savedDocument = await insertRow(
      "documents",
      {
        title: analysis.title || file.name.replace(/\.[^.]+$/, ""),
        file_name: file.name,
        file_type: extension,
        category_id: categoryId,
        document_text: extractedText,
        ...(userId ? { user_id: userId } : {}),
      },
      accessToken,
    );

    if (!isSavedDocument(savedDocument)) {
      throw new ServiceError(
        "PERSISTENCE_FAILED",
        "Supabase returned a document that did not match the saved-document contract.",
      );
    }

    await insertRow(
      "analyses",
      {
        document_id: savedDocument.id,
        title: analysis.title,
        summary: analysis.summary,
        key_points: analysis.keyPoints,
        entities: analysis.entities,
        action_items: analysis.actionItems,
        risks: analysis.risks,
        open_questions: analysis.openQuestions,
        ...(userId ? { user_id: userId } : {}),
      },
      accessToken,
    );

    const payload: UploadResponse = {
      document: savedDocument,
      analysis,
      extractedText,
    };
    return Response.json(payload, { status: 201 });
  } catch (error) {
    return failure(error);
  }
}