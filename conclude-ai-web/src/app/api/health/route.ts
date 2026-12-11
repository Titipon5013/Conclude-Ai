import { checkLlmHealth, getModelConfiguration } from "@/lib/llm-client";
import { errorResponseFor } from "@/lib/http";
import { checkOcrHealth } from "@/lib/ocr-client";
import {
  checkSupabaseHealth,
  getAccessToken,
} from "@/lib/supabase/server";
import type { HealthResponse } from "@/types/conclude";

export async function GET(request: Request): Promise<Response> {
  let accessToken: string | undefined;
  try {
    accessToken = getAccessToken(request);
  } catch (error) {
    return errorResponseFor(error, "Health status could not be loaded.");
  }
  try {
    const [ocr, llm, supabase] = await Promise.all([
      checkOcrHealth(),
      checkLlmHealth(),
      checkSupabaseHealth(accessToken),
    ]);
    const modelConfiguration = getModelConfiguration();
    const payload: HealthResponse = {
      ocr,
      llm,
      supabase,
      model:
        llm.activeModel ??
        modelConfiguration.configured ??
        modelConfiguration.fallback ??
        "UNCONFIGURED",
      configuredModel: modelConfiguration.configured,
      fallbackModel: modelConfiguration.fallback,
      activeModel: llm.activeModel,
      checkedAt: new Date().toISOString(),
    };
    return Response.json(payload, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return errorResponseFor(error, "Health status could not be loaded.");
  }
}