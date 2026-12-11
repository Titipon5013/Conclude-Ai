import {
  buildRefinementSystemPrompt,
  buildRefinementUserPrompt,
  buildSummarySystemPrompt,
  buildSummaryUserPrompt,
} from "@/lib/prompts";
import { ServiceError, readJson } from "@/lib/http";
import {
  isAnalysisDraft,
  isRecord,
  type AnalysisDraft,
  type ChatMessage,
  type ServiceHealth,
} from "@/types/conclude";

const DEFAULT_TIMEOUT_MS = 90_000;
const DEFAULT_MODEL = "qwen3-coder:30b-128k";

function getBaseUrl(): string {
  const value =
    process.env.LLM_API_URL ??
    process.env.NEXT_PUBLIC_LLM_API_URL ??
    "https://llm-api.rush0100.com";
  return value.replace(/\/+$/, "");
}

function getModel(): string {
  return process.env.OLLAMA_MODEL?.trim() || DEFAULT_MODEL;
}

function getTimeoutMs(): number {
  const configured = Number(process.env.LLM_REQUEST_TIMEOUT_MS);
  return Number.isFinite(configured) && configured > 0
    ? configured
    : DEFAULT_TIMEOUT_MS;
}

function parseJsonContent(content: string): unknown {
  const trimmed = content
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "");
  try {
    return JSON.parse(trimmed) as unknown;
  } catch {
    throw new ServiceError(
      "LLM_UNAVAILABLE",
      "The LLM returned content that did not match the required JSON contract.",
    );
  }
}

async function callModel(
  systemPrompt: string,
  userPrompt: string,
): Promise<string> {
  let response: Response;
  try {
    response = await fetch(`${getBaseUrl()}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: getModel(),
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
        stream: false,
        format: "json",
      }),
      signal: AbortSignal.timeout(getTimeoutMs()),
      cache: "no-store",
    });
  } catch {
    throw new ServiceError(
      "LLM_UNAVAILABLE",
      "Could not connect to the LLM service.",
    );
  }

  if (!response.ok) {
    throw new ServiceError(
      "LLM_UNAVAILABLE",
      "The LLM service could not complete the request.",
      502,
      { upstreamStatus: response.status },
    );
  }

  const payload = await readJson(response);
  if (
    !isRecord(payload) ||
    !isRecord(payload.message) ||
    typeof payload.message.content !== "string"
  ) {
    throw new ServiceError(
      "LLM_UNAVAILABLE",
      "The LLM service returned an invalid response.",
    );
  }
  return payload.message.content;
}

function validateDraft(value: unknown): AnalysisDraft {
  if (!isAnalysisDraft(value)) {
    throw new ServiceError(
      "LLM_UNAVAILABLE",
      "The LLM response did not match the analysis contract.",
    );
  }
  return value;
}

export async function summarizeDocument(
  documentText: string,
): Promise<AnalysisDraft> {
  const payload = parseJsonContent(
    await callModel(
      buildSummarySystemPrompt(),
      buildSummaryUserPrompt(documentText),
    ),
  );
  return validateDraft(payload);
}

export async function refineDraft(input: {
  documentText: string;
  currentDraft: AnalysisDraft;
  chatHistory: ChatMessage[];
  message: string;
}): Promise<{ reply: string; draft: AnalysisDraft }> {
  const payload = parseJsonContent(
    await callModel(
      buildRefinementSystemPrompt(),
      buildRefinementUserPrompt(input),
    ),
  );
  if (
    !isRecord(payload) ||
    typeof payload.reply !== "string" ||
    !isAnalysisDraft(payload.draft)
  ) {
    throw new ServiceError(
      "LLM_UNAVAILABLE",
      "The LLM response did not match the refinement contract.",
    );
  }
  return { reply: payload.reply, draft: validateDraft(payload.draft) };
}

export async function checkLlmHealth(): Promise<ServiceHealth> {
  const startedAt = Date.now();
  try {
    const response = await fetch(`${getBaseUrl()}/api/tags`, {
      signal: AbortSignal.timeout(getTimeoutMs()),
      cache: "no-store",
    });
    if (!response.ok) {
      return {
        state: "offline",
        latencyMs: Date.now() - startedAt,
        statusCode: response.status,
        message: "LLM health check failed.",
      };
    }

    const payload = await readJson(response);
    if (
      !isRecord(payload) ||
      !Array.isArray(payload.models) ||
      !payload.models.every(
        (model) =>
          isRecord(model) &&
          (typeof model.name === "string" || typeof model.model === "string"),
      )
    ) {
      return {
        state: "offline",
        latencyMs: Date.now() - startedAt,
        statusCode: response.status,
        message: "LLM health response was invalid.",
      };
    }
    const modelIsAvailable = payload.models.some(
      (model) =>
        isRecord(model) &&
        (model.name === getModel() || model.model === getModel()),
    );
    return {
      state: modelIsAvailable ? "online" : "offline",
      latencyMs: Date.now() - startedAt,
      statusCode: response.status,
      ...(modelIsAvailable
        ? {}
        : { message: `Configured model ${getModel()} is not available.` }),
    };
  } catch {
    return {
      state: "offline",
      latencyMs: Date.now() - startedAt,
      message: "LLM service could not be reached.",
    };
  }
}

export { getModel };