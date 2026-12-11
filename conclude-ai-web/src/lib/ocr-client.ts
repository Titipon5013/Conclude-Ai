import { ServiceError, readJson } from "@/lib/http";
import { isRecord } from "@/types/conclude";
import type { ServiceHealth } from "@/types/conclude";

const DEFAULT_TIMEOUT_MS = 30_000;

function getBaseUrl(): string {
  const value =
    process.env.OCR_API_URL ??
    process.env.NEXT_PUBLIC_OCR_API_URL ??
    "https://ocr-api.rush0100.com";
  return value.replace(/\/+$/, "");
}

function getTimeoutMs(): number {
  const configured = Number(process.env.OCR_REQUEST_TIMEOUT_MS);
  return Number.isFinite(configured) && configured > 0
    ? configured
    : DEFAULT_TIMEOUT_MS;
}

export async function checkOcrHealth(): Promise<ServiceHealth> {
  const startedAt = Date.now();
  try {
    const response = await fetch(`${getBaseUrl()}/healthz`, {
      signal: AbortSignal.timeout(getTimeoutMs()),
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
    response = await fetch(`${getBaseUrl()}/extract`, {
      method: "POST",
      body,
      signal: AbortSignal.timeout(getTimeoutMs()),
      cache: "no-store",
    });
  } catch {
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

  const payload = await readJson(response);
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