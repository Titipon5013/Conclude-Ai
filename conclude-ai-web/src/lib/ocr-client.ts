import { ServiceError, readJson } from "@/lib/http";
import { ConfigurationError, getOcrConfig } from "@/lib/config";
import { isRecord } from "@/types/conclude";
import type { ServiceHealth } from "@/types/conclude";

function configuredEndpoint(kind: "health" | "extract"): {
  url: string;
  timeoutMs: number;
} {
  const config = getOcrConfig();
  if (!config.url) {
    throw new ServiceError(
      "OCR_UNAVAILABLE",
      "The OCR service is not configured.",
      503,
    );
  }
  return {
    url: `${config.url}${kind === "health" ? config.healthPath : config.extractPath}`,
    timeoutMs: config.timeoutMs,
  };
}

export async function checkOcrHealth(): Promise<ServiceHealth> {
  const startedAt = Date.now();
  try {
    const endpoint = configuredEndpoint("health");
    const response = await fetch(endpoint.url, {
      signal: AbortSignal.timeout(endpoint.timeoutMs),
      cache: "no-store",
    });
    return {
      state: response.ok ? "online" : "offline",
      latencyMs: Date.now() - startedAt,
      statusCode: response.status,
      ...(response.ok ? {} : { message: "OCR health check failed." }),
    };
  } catch {
    return {
      state: "offline",
      latencyMs: Date.now() - startedAt,
      message: "OCR service could not be reached.",
    };
  }
}

export async function extractText(file: File): Promise<string> {
  const body = new FormData();
  body.append("file", file, file.name);

  let response: Response;
  try {
    const endpoint = configuredEndpoint("extract");
    response = await fetch(endpoint.url, {
      method: "POST",
      body,
      signal: AbortSignal.timeout(endpoint.timeoutMs),
      cache: "no-store",
    });
  } catch (error) {
    if (error instanceof ServiceError || error instanceof ConfigurationError) {
      throw error;
    }
    throw new ServiceError(
      "OCR_UNAVAILABLE",
      "Could not connect to the OCR service.",
    );
  }

  if (!response.ok) {
    throw new ServiceError(
      "OCR_UNAVAILABLE",
      "The OCR service could not extract text from this file.",
      502,
      { upstreamStatus: response.status },
    );
  }

  let payload: unknown;
  try {
    payload = await readJson(response);
  } catch {
    throw new ServiceError(
      "OCR_UNAVAILABLE",
      "The OCR service returned an invalid response.",
    );
  }
  const text =
    isRecord(payload) && typeof payload.text === "string"
      ? payload.text
      : isRecord(payload) && typeof payload.extracted_text === "string"
        ? payload.extracted_text
        : null;

  if (text === null || text.trim().length === 0) {
    throw new ServiceError(
      "OCR_UNAVAILABLE",
      "The OCR service returned no extracted text.",
    );
  }
  return text.trim();
}