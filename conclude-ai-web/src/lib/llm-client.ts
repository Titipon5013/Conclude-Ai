import { getRuntimeConfig } from "@/lib/config";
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

interface ModelConfiguration {
  configured: string | null;
  fallback: string | null;
}

function getModelConfiguration(): ModelConfiguration {
  const { model, fallbackModel } = getRuntimeConfig().llm;
  return { configured: model, fallback: fallbackModel };
}

function getModelCandidates(): string[] {
  const { configured, fallback } = getModelConfiguration();
  return [...new Set([configured, fallback].filter((model): model is string => Boolean(model)))];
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

async function callModelWithName(
  model: string,
  systemPrompt: string,
  userPrompt: string,
): Promise<string> {
  const { url, timeoutMs } = getRuntimeConfig().llm;
  if (!url) {
    throw new ServiceError(
      "LLM_UNAVAILABLE",
      "The LLM service is not configured.",
      503,
    );
  }

  let response: Response;
  try {
    response = await fetch(`${url}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
        stream: false,
        format: "json",
      }),
      signal: AbortSignal.timeout(timeoutMs),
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

  let payload: unknown;
  try {
    payload = await readJson(response);
  } catch {
    throw new ServiceError(
      "LLM_UNAVAILABLE",
      "The LLM service returned an invalid response.",
    );
  }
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

async function callModel(
  systemPrompt: string,
  userPrompt: string,
): Promise<string> {
  const candidates = getModelCandidates();
  if (candidates.length === 0) {
    throw new ServiceError(
      "CONFIGURATION_ERROR",
      "Set OLLAMA_MODEL or OLLAMA_FALLBACK_MODEL to use the LLM service.",
      503,
    );
  }

  let lastError: unknown;
  for (const model of candidates) {
    try {
      return await callModelWithName(model, systemPrompt, userPrompt);
    } catch (error) {
      lastError = error;
    }
  }
  if (lastError instanceof ServiceError) throw lastError;
  throw new ServiceError(
    "LLM_UNAVAILABLE",
    "The configured LLM models could not complete the request.",
  );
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
  const { preferences } = getRuntimeConfig();
  const payload = parseJsonContent(
    await callModel(
      buildSummarySystemPrompt(preferences),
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
  const { preferences } = getRuntimeConfig();
  const payload = parseJsonContent(
    await callModel(
      buildRefinementSystemPrompt(preferences),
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

export async function checkLlmHealth(): Promise<
  ServiceHealth & { activeModel: string | null }
> {
  const startedAt = Date.now();
  try {
    const config = getRuntimeConfig().llm;
    const candidates = getModelCandidates();
    if (!config.url || candidates.length === 0) {
      return {
        state: "offline",
        latencyMs: null,
        activeModel: null,
        message: !config.url
          ? "LLM service is not configured."
          : "No LLM model is configured.",
      };
    }

    const response = await fetch(`${config.url}/api/tags`, {
      signal: AbortSignal.timeout(config.timeoutMs),
      cache: "no-store",
    });
    if (!response.ok) {
      return {
        state: "offline",
        latencyMs: Date.now() - startedAt,
        statusCode: response.status,
        activeModel: null,
        message: "LLM health check failed.",
      };
    }

    let payload: unknown;
    try {
      payload = await readJson(response);
    } catch {
      return {
        state: "offline",
        latencyMs: Date.now() - startedAt,
        statusCode: response.status,
        activeModel: null,
        message: "LLM health response was invalid.",
      };
    }
    const models = isRecord(payload) ? payload.models : undefined;
    if (
      !Array.isArray(models) ||
      !models.every(
        (model) =>
          isRecord(model) &&
          (typeof model.name === "string" || typeof model.model === "string"),
      )
    ) {
      return {
        state: "offline",
        latencyMs: Date.now() - startedAt,
        statusCode: response.status,
        activeModel: null,
        message: "LLM health response was invalid.",
      };
    }
    const activeModel =
      candidates.find((candidate) =>
        models.some(
          (model) =>
            isRecord(model) &&
            (model.name === candidate || model.model === candidate),
        ),
      ) ?? null;
    return {
      state: activeModel ? "online" : "offline",
      latencyMs: Date.now() - startedAt,
      statusCode: response.status,
      activeModel,
      ...(activeModel
        ? {}
        : { message: "No configured LLM model is available." }),
    };
  } catch {
    return {
      state: "offline",
      latencyMs: Date.now() - startedAt,
      activeModel: null,
      message: "LLM service could not be reached.",
    };
  }
}

export function getModel(): string {
  const models = getModelConfiguration();
  return models.configured ?? models.fallback ?? "UNCONFIGURED";
}

export { getModelConfiguration };
