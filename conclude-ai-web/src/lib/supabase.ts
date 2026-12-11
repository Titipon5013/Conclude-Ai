import { ServiceError } from "@/lib/http";
import { isRecord } from "@/types/conclude";

export interface SupabaseRequestOptions {
  method?: "GET" | "POST";
  query?: Record<string, string>;
  body?: unknown;
  accessToken?: string;
}

function getConfig(): { url: string; key: string } {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/+$/, "");
  const key =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) {
    throw new ServiceError(
      "SUPABASE_UNAVAILABLE",
      "Supabase is not configured.",
      503,
    );
  }
  return { url, key };
}

export function getAccessToken(request: Request): string | undefined {
  const authorization = request.headers.get("authorization");
  if (!authorization) return undefined;
  const match = /^Bearer ([A-Za-z0-9._~-]+)$/.exec(authorization);
  if (!match) {
    throw new ServiceError(
      "BAD_REQUEST",
      "The Supabase authorization header is invalid.",
      401,
    );
  }
  return match[1];
}

export async function getAuthenticatedUserId(
  accessToken?: string,
): Promise<string | undefined> {
  if (!accessToken) return undefined;
  const { url, key } = getConfig();
  let response: Response;
  try {
    response = await fetch(`${url}/auth/v1/user`, {
      headers: {
        apikey: key,
        Authorization: `Bearer ${accessToken}`,
      },
      signal: AbortSignal.timeout(10_000),
      cache: "no-store",
    });
  } catch {
    throw new ServiceError(
      "SUPABASE_UNAVAILABLE",
      "Could not verify the active Supabase session.",
      503,
    );
  }
  if (!response.ok) {
    throw new ServiceError(
      "BAD_REQUEST",
      "The Supabase session is invalid or expired.",
      401,
      { upstreamStatus: response.status },
    );
  }
  let user: unknown;
  try {
    user = await response.json();
  } catch {
    throw new ServiceError(
      "SUPABASE_UNAVAILABLE",
      "Supabase returned an invalid session response.",
      502,
    );
  }
  if (!isRecord(user) || typeof user.id !== "string") {
    throw new ServiceError(
      "SUPABASE_UNAVAILABLE",
      "Supabase returned an invalid session response.",
      502,
    );
  }
  return user.id;
}

export async function supabaseRequest(
  table: string,
  options: SupabaseRequestOptions = {},
): Promise<unknown> {
  const { url, key } = getConfig();
  const query = new URLSearchParams(options.query);
  const target = `${url}/rest/v1/${encodeURIComponent(table)}${query.size ? `?${query}` : ""}`;
  let response: Response;

  try {
    response = await fetch(target, {
      method: options.method ?? "GET",
      headers: {
        apikey: key,
        Authorization: `Bearer ${options.accessToken ?? key}`,
        Accept: "application/json",
        ...(options.body === undefined
          ? {}
          : { "Content-Type": "application/json" }),
        ...(options.method === "POST"
          ? { Prefer: "return=representation" }
          : {}),
      },
      ...(options.body === undefined
        ? {}
        : { body: JSON.stringify(options.body) }),
      signal: AbortSignal.timeout(15_000),
      cache: "no-store",
    });
  } catch {
    throw new ServiceError(
      "SUPABASE_UNAVAILABLE",
      "Could not connect to Supabase.",
      503,
    );
  }

  if (!response.ok) {
    throw new ServiceError(
      "PERSISTENCE_FAILED",
      "Supabase rejected the database request. Check the table schema and RLS policies.",
      502,
      { upstreamStatus: response.status },
    );
  }

  if (response.status === 204) return [];
  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new ServiceError(
      "PERSISTENCE_FAILED",
      "Supabase returned an invalid database response.",
      502,
    );
  }
  return payload;
}

export async function insertRow(
  table: string,
  row: Record<string, unknown>,
  accessToken?: string,
): Promise<Record<string, unknown>> {
  const payload = await supabaseRequest(table, {
    method: "POST",
    body: row,
    accessToken,
  });
  if (
    !Array.isArray(payload) ||
    payload.length === 0 ||
    !isRecord(payload[0])
  ) {
    throw new ServiceError(
      "PERSISTENCE_FAILED",
      `Supabase did not return the saved ${table} record.`,
      502,
    );
  }
  return payload[0];
}

export async function checkSupabaseHealth(
  accessToken?: string,
): Promise<{
  state: "online" | "offline" | "unknown";
  latencyMs: number | null;
  statusCode?: number;
  message?: string;
}> {
  const startedAt = Date.now();
  try {
    const categories = await supabaseRequest("categories", {
      query: { select: "id", limit: "1" },
      accessToken,
    });
    if (!Array.isArray(categories)) {
      return {
        state: "offline",
        latencyMs: Date.now() - startedAt,
        message: "Supabase returned an invalid categories response.",
      };
    }
    return {
      state: "online",
      latencyMs: Date.now() - startedAt,
      statusCode: 200,
    };
  } catch (error) {
    return {
      state: "offline",
      latencyMs: Date.now() - startedAt,
      ...(error instanceof ServiceError && error.details?.upstreamStatus
        ? { statusCode: Number(error.details.upstreamStatus) }
        : {}),
      message:
        "Supabase is unreachable or the categories table is not readable.",
    };
  }
}
