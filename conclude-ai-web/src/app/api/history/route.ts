import { errorResponse, ServiceError } from "@/lib/http";
import { getAccessToken, supabaseRequest } from "@/lib/supabase/server";
import type {
  AnalysisDraft,
  ApiError,
  Category,
  SavedDocument,
} from "@/types/conclude";
import {
  isAnalysisDraft,
  isCategory,
  isRecord,
  isSavedDocument,
} from "@/types/conclude";

interface HistoryResponse {
  categories: Category[];
  documents: SavedDocument[];
}

function analysisFromRow(value: unknown): AnalysisDraft | null {
  if (!isRecord(value)) return null;
  const candidate = {
    title: value.title,
    summary: value.summary,
    keyPoints: value.key_points,
    entities: value.entities,
    actionItems: value.action_items,
    risks: value.risks,
    openQuestions: value.open_questions,
  };
  return isAnalysisDraft(candidate) ? candidate : null;
}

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
    { code: "INTERNAL_ERROR", message: "Saved history could not be loaded." },
    500,
  );
}

export async function GET(request: Request): Promise<Response> {
  try {
    const accessToken = getAccessToken(request);
    const [categoryRows, documentRows] = await Promise.all([
      supabaseRequest("categories", {
        query: { select: "*", order: "name.asc" },
        accessToken,
      }),
      supabaseRequest("documents", {
        query: { select: "*", order: "created_at.desc", limit: "20" },
        accessToken,
      }),
    ]);

    if (
      !Array.isArray(categoryRows) ||
      !categoryRows.every(isCategory) ||
      !Array.isArray(documentRows)
    ) {
      throw new ServiceError(
        "PERSISTENCE_FAILED",
        "Supabase data did not match the history contract.",
      );
    }

    const documents: SavedDocument[] = [];
    for (const row of documentRows) {
      if (!isRecord(row)) {
        throw new ServiceError(
          "PERSISTENCE_FAILED",
          "Supabase returned an invalid document record.",
        );
      }

      const base = {
        id: row.id,
        title: row.title,
        file_name: row.file_name,
        file_type: row.file_type,
        category_id: row.category_id ?? null,
        created_at: row.created_at,
        ...(typeof row.document_text === "string"
          ? { document_text: row.document_text }
          : {}),
      };
      if (!isSavedDocument(base)) {
        throw new ServiceError(
          "PERSISTENCE_FAILED",
          "Supabase document data did not match the history contract.",
        );
      }

      const analysisRows = await supabaseRequest("analyses", {
        query: {
          select: "*",
          document_id: `eq.${base.id}`,
          order: "created_at.desc",
          limit: "1",
        },
        accessToken,
      });
      if (!Array.isArray(analysisRows)) {
        throw new ServiceError(
          "PERSISTENCE_FAILED",
          "Supabase returned invalid analysis history.",
        );
      }
      const analysis =
        analysisRows.length > 0 ? analysisFromRow(analysisRows[0]) : null;
      if (analysisRows.length > 0 && analysis === null) {
        throw new ServiceError(
          "PERSISTENCE_FAILED",
          "Supabase analysis data did not match the saved-draft contract.",
        );
      }
      documents.push({ ...base, analysis });
    }

    const payload: HistoryResponse = {
      categories: categoryRows,
      documents,
    };
    return Response.json(payload, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return failure(error);
  }
}
