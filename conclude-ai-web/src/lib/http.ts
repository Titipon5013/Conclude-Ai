import { ConfigurationError } from "@/lib/config";
import type { ApiError, ApiErrorResponse } from "@/types/conclude";
import { isRecord } from "@/types/conclude";

export class ServiceError extends Error {
  constructor(
    public readonly code: ApiError["code"],
    message: string,
    public readonly status = 502,
    public readonly details?: ApiError["details"],
  ) {
    super(message);
    this.name = "ServiceError";
  }
}

export function errorResponse(
  error: ApiError,
  status: number,
): Response {
  const body: ApiErrorResponse = { error };
  return Response.json(body, { status });
}

export function errorResponseFor(error: unknown, fallback: string): Response {
  if (error instanceof ServiceError) {
    const body: ApiError = {
      code: error.code,
      message: error.message,
      ...(error.details ? { details: error.details } : {}),
    };
    return errorResponse(body, error.status);
  }
  if (error instanceof ConfigurationError) {
    return errorResponse(
      {
        code: "CONFIGURATION_ERROR",
        message: "Application service configuration is invalid.",
        details: { variable: error.variable },
      },
      503,
    );
  }
  return errorResponse(
    { code: "INTERNAL_ERROR", message: fallback },
    500,
  );
}

export async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    throw new ServiceError(
      "INTERNAL_ERROR",
      "A service returned an invalid response.",
    );
  }
}

export function errorFromResponse(
  payload: unknown,
  fallback: string,
): string {
  if (
    isRecord(payload) &&
    isRecord(payload.error) &&
    typeof payload.error.message === "string"
  ) {
    return payload.error.message;
  }
  return fallback;
}
