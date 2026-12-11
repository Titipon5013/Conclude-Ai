import { checkLlmHealth, getModel } from "@/lib/llm-client";
import { errorResponse, ServiceError } from "@/lib/http";
import { checkOcrHealth } from "@/lib/ocr-client";
import { checkSupabaseHealth, getAccessToken } from "@/lib/supabase/server";
import type { HealthResponse } from "@/types/conclude";

export async function GET(request: Request): Promise<Response> {
  let accessToken: string | undefined;
  try {
    accessToken = getAccessToken(request);
  } catch (error) {
    if (error instanceof ServiceError) {
      return errorResponse(
        {
          code: error.code,
          message: error.message,
          ...(error.details ? { details: error.details } : {}),
        },
        error.status,
      );
    }
    return errorResponse(
      { code: "INTERNAL_ERROR", message: "Health status could not be loaded." },
      500,
    );
  }
  const [ocr, llm, supabase] = await Promise.all([
    checkOcrHealth(),
    checkLlmHealth(),
    checkSupabaseHealth(accessToken),
  ]);
  const payload: HealthResponse = {
    ocr,
    llm,
    supabase,
    model: getModel(),
    checkedAt: new Date().toISOString(),
  };
  return Response.json(payload, {
    headers: { "Cache-Control": "no-store" },
  });
}