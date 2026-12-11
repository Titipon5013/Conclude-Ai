export class ConfigurationError extends Error {
  constructor(
    public readonly variable: string,
    message: string,
  ) {
    super(message);
    this.name = "ConfigurationError";
  }
}

export interface RuntimeConfig {
  ocr: {
    url: string | null;
    healthPath: string;
    extractPath: string;
    timeoutMs: number;
    maxUploadBytes: number;
  };
  llm: {
    url: string | null;
    model: string | null;
    fallbackModel: string | null;
    timeoutMs: number;
  };
  preferences: {
    analysisMode: string;
    language: string;
  };
  supabase: {
    url: string | null;
    key: string | null;
  };
}

const DEFAULT_OCR_HEALTH_PATH = "/healthz";
const DEFAULT_OCR_EXTRACT_PATH = "/extract";
const DEFAULT_OCR_TIMEOUT_MS = 30_000;
const DEFAULT_LLM_TIMEOUT_MS = 90_000;
const DEFAULT_MAX_UPLOAD_MB = 20;

function optionalUrl(value: string | undefined, variable: string): string | null {
  const candidate = value?.trim();
  if (!candidate) return null;

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    throw new ConfigurationError(variable, `${variable} must be a valid HTTP(S) URL.`);
  }
  if (
    (parsed.protocol !== "http:" && parsed.protocol !== "https:") ||
    parsed.username ||
    parsed.password
  ) {
    throw new ConfigurationError(variable, `${variable} must be a valid HTTP(S) URL.`);
  }
  return candidate.replace(/\/+$/, "");
}

function requestPath(
  value: string | undefined,
  fallback: string,
  variable: string,
): string {
  const path = value?.trim() || fallback;
  if (
    !path.startsWith("/") ||
    path.startsWith("//") ||
    path.includes("://") ||
    path.includes("\\") ||
    path.includes("?") ||
    path.includes("#") ||
    path.split("/").some((part) => part === "..") ||
    /\s/.test(path)
  ) {
    throw new ConfigurationError(
      variable,
      `${variable} must be a relative absolute-path such as /healthz.`,
    );
  }
  return path.replace(/\/+$/, "") || "/";
}

function positiveNumber(
  value: string | undefined,
  fallback: number,
  variable: string,
): number {
  if (value === undefined || value.trim() === "") return fallback;
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) {
    throw new ConfigurationError(variable, `${variable} must be a positive number.`);
  }
  return number;
}

function requestTimeout(
  value: string | undefined,
  fallback: number,
  variable: string,
): number {
  const timeoutMs = positiveNumber(value, fallback, variable);
  if (timeoutMs > 2_147_483_647) {
    throw new ConfigurationError(
      variable,
      `${variable} must not exceed the supported timeout range.`,
    );
  }
  return timeoutMs;
}

function optionalName(value: string | undefined): string | null {
  const name = value?.trim();
  return name || null;
}

function supabaseConfig(): RuntimeConfig["supabase"] {
  return {
    url: optionalUrl(
      process.env.NEXT_PUBLIC_SUPABASE_URL,
      "NEXT_PUBLIC_SUPABASE_URL",
    ),
    key:
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ||
      null,
  };
}

export function getOcrConfig(): RuntimeConfig["ocr"] {
  const maxUploadMb = positiveNumber(
    process.env.MAX_UPLOAD_MB,
    DEFAULT_MAX_UPLOAD_MB,
    "MAX_UPLOAD_MB",
  );
  const maxUploadBytes = Math.floor(maxUploadMb * 1024 * 1024);
  if (!Number.isSafeInteger(maxUploadBytes)) {
    throw new ConfigurationError(
      "MAX_UPLOAD_MB",
      "MAX_UPLOAD_MB is outside the supported size range.",
    );
  }
  return {
    url: optionalUrl(process.env.OCR_API_URL, "OCR_API_URL"),
    healthPath: requestPath(
      process.env.OCR_HEALTH_PATH,
      DEFAULT_OCR_HEALTH_PATH,
      "OCR_HEALTH_PATH",
    ),
    extractPath: requestPath(
      process.env.OCR_EXTRACT_PATH,
      DEFAULT_OCR_EXTRACT_PATH,
      "OCR_EXTRACT_PATH",
    ),
    timeoutMs: requestTimeout(
      process.env.OCR_REQUEST_TIMEOUT_MS,
      DEFAULT_OCR_TIMEOUT_MS,
      "OCR_REQUEST_TIMEOUT_MS",
    ),
    maxUploadBytes,
  };
}

export function getLlmConfig(): RuntimeConfig["llm"] {
  return {
    url: optionalUrl(process.env.LLM_API_URL, "LLM_API_URL"),
    model: optionalName(process.env.OLLAMA_MODEL),
    fallbackModel: optionalName(process.env.OLLAMA_FALLBACK_MODEL),
    timeoutMs: requestTimeout(
      process.env.LLM_REQUEST_TIMEOUT_MS,
      DEFAULT_LLM_TIMEOUT_MS,
      "LLM_REQUEST_TIMEOUT_MS",
    ),
  };
}

export function getPromptPreferences(): RuntimeConfig["preferences"] {
  return {
    analysisMode: process.env.DEFAULT_ANALYSIS_MODE?.trim() || "summary",
    language: process.env.DEFAULT_LANGUAGE?.trim() || "en",
  };
}

export function getRuntimeConfig(): RuntimeConfig {
  return {
    ocr: getOcrConfig(),
    llm: getLlmConfig(),
    preferences: getPromptPreferences(),
    supabase: supabaseConfig(),
  };
}

export function getSupabasePublicConfig(): { url: string; key: string } {
  const { url, key } = supabaseConfig();
  if (!url || !key) {
    throw new ConfigurationError(
      "NEXT_PUBLIC_SUPABASE_URL",
      "Set NEXT_PUBLIC_SUPABASE_URL and a publishable or anon key.",
    );
  }
  return { url, key };
}
