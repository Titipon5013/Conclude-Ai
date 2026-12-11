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
