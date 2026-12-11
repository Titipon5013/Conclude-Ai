import { errorResponse, ServiceError } from "@/lib/http";
import { refineDraft } from "@/lib/llm-client";
import {
  getAccessToken,
  getAuthenticatedUserId,
  insertRow,
} from "@/lib/supabase/server";
import type { ApiError, AskRequest, AskResponse } from "@/types/conclude";
import {
  isAnalysisDraft,
  isChatMessage,
  isRecord,
} from "@/types/conclude";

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
    { code: "INTERNAL_ERROR", message: "The request could not be completed." },
    500,
  );
}

function validateBody(value: unknown): AskRequest | null {
  if (!isRecord(value)) return null;
  const { documentText, currentDraft, chatHistory, message, documentId, chatSessionId } =
    value;
  if (
    typeof documentText !== "string" ||
    !documentText.trim() ||
    documentText.length > 200_000 ||
    !isAnalysisDraft(currentDraft) ||
    !Array.isArray(chatHistory) ||
    chatHistory.length > 40 ||
    !chatHistory.every(isChatMessage) ||
    typeof message !== "string" ||
    !message.trim() ||
    message.length > 4_000 ||
    (typeof documentId !== "string" || !documentId.trim() || documentId.length > 128) ||
    (chatSessionId !== undefined &&
      (typeof chatSessionId !== "string" || chatSessionId.length > 128))
  ) {
    return null;
  }
  return {
    documentText,
    currentDraft,
    chatHistory: chatHistory.filter(isChatMessage),
    message: message.trim(),
    documentId,
    ...(typeof chatSessionId === "string" ? { chatSessionId } : {}),
  };
}

export async function POST(request: Request): Promise<Response> {
  const contentLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > 1_000_000) {
    return errorResponse(
      { code: "BAD_REQUEST", message: "The request body exceeds the allowed size." },
      413,
    );
  }
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return errorResponse(
      { code: "BAD_REQUEST", message: "A valid JSON request body is required." },
      400,
    );
  }

  const input = validateBody(rawBody);
  if (!input) {
    return errorResponse(
      {
        code: "BAD_REQUEST",
        message:
          "Provide documentText, currentDraft, chatHistory, and a message that match the request contract.",
      },
      400,
    );
  }

  try {
    const accessToken = getAccessToken(request);
    const userId = await getAuthenticatedUserId(accessToken);
    const result = await refineDraft(input);
    let chatSessionId = input.chatSessionId;

    if (input.documentId) {
      if (!chatSessionId) {
        const session = await insertRow(
          "chat_sessions",
          {
            document_id: input.documentId,
            ...(userId ? { user_id: userId } : {}),
          },
          accessToken,
        );
        if (typeof session.id !== "string") {
          throw new ServiceError(
            "PERSISTENCE_FAILED",
            "Supabase did not return a valid chat session identifier.",
          );
        }
        chatSessionId = session.id;
      }

      await insertRow(
        "chat_messages",
        {
          chat_session_id: chatSessionId,
          role: "user",
          content: input.message,
          ...(userId ? { user_id: userId } : {}),
        },
        accessToken,
      );
      await insertRow(
        "chat_messages",
        {
          chat_session_id: chatSessionId,
          role: "assistant",
          content: result.reply,
          ...(userId ? { user_id: userId } : {}),
        },
        accessToken,
      );
    }

    const payload: AskResponse = {
      ...result,
      ...(chatSessionId ? { chatSessionId } : {}),
    };
    return Response.json(payload);
  } catch (error) {
    return failure(error);
  }
}