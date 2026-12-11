export type ThemeState = "light" | "dark";

export type ServiceState = "online" | "offline" | "unknown";

export interface ServiceHealth {
  state: ServiceState;
  latencyMs: number | null;
  statusCode?: number;
  message?: string;
}

export interface HealthResponse {
  ocr: ServiceHealth;
  llm: ServiceHealth;
  supabase: ServiceHealth;
  model: string;
  configuredModel?: string | null;
  fallbackModel?: string | null;
  activeModel?: string | null;
  checkedAt: string;
}

export interface Category {
  id: string;
  name: string;
  description?: string | null;
}

export interface DraftEntity {
  name: string;
  type: string;
}

export interface AnalysisDraft {
  title: string;
  summary: string;
  keyPoints: string[];
  entities: DraftEntity[];
  actionItems: string[];
  risks: string[];
  openQuestions: string[];
}

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  createdAt?: string;
}

export interface SavedDocument {
  id: string;
  title: string;
  file_name: string;
  file_type: string;
  category_id: string | null;
  created_at: string;
  document_text?: string;
  analysis?: AnalysisDraft | null;
}

export interface UploadResponse {
  document: SavedDocument;
  analysis: AnalysisDraft;
  extractedText: string;
}

export interface AskRequest {
  documentText: string;
  currentDraft: AnalysisDraft;
  chatHistory: ChatMessage[];
  message: string;
  documentId: string;
  chatSessionId?: string;
}

export interface AskResponse {
  reply: string;
  draft: AnalysisDraft;
  chatSessionId?: string;
}

export type ApiErrorCode =
  | "BAD_REQUEST"
  | "UNSUPPORTED_FILE"
  | "FILE_TOO_LARGE"
  | "CONFIGURATION_ERROR"
  | "OCR_UNAVAILABLE"
  | "LLM_UNAVAILABLE"
  | "SUPABASE_UNAVAILABLE"
  | "PERSISTENCE_FAILED"
  | "INTERNAL_ERROR";

const API_ERROR_CODES: readonly ApiErrorCode[] = [
  "BAD_REQUEST",
  "UNSUPPORTED_FILE",
  "FILE_TOO_LARGE",
  "CONFIGURATION_ERROR",
  "OCR_UNAVAILABLE",
  "LLM_UNAVAILABLE",
  "SUPABASE_UNAVAILABLE",
  "PERSISTENCE_FAILED",
  "INTERNAL_ERROR",
];

export function isApiErrorCode(value: unknown): value is ApiErrorCode {
  return (
    typeof value === "string" &&
    API_ERROR_CODES.includes(value as ApiErrorCode)
  );
}

export interface ApiError {
  code: ApiErrorCode;
  message: string;
  details?: Record<string, string | number | boolean | null>;
}

export interface ApiErrorResponse {
  error: ApiError;
}

export function isApiErrorResponse(value: unknown): value is ApiErrorResponse {
  return (
    isRecord(value) &&
    isRecord(value.error) &&
    isApiErrorCode(value.error.code) &&
    typeof value.error.message === "string" &&
    (value.error.details === undefined || isRecord(value.error.details))
  );
}

export type ProcessingState =
  | { status: "idle" }
  | { status: "validating"; fileName: string }
  | { status: "extracting"; fileName: string }
  | { status: "analyzing"; fileName: string }
  | { status: "saving"; fileName: string }
  | { status: "complete"; fileName: string }
  | { status: "error"; error: ApiError };

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isAnalysisDraft(value: unknown): value is AnalysisDraft {
  if (!isRecord(value)) return false;
  const isStringArray = (item: unknown) =>
    Array.isArray(item) && item.every((entry) => typeof entry === "string");

  return (
    typeof value.title === "string" &&
    typeof value.summary === "string" &&
    isStringArray(value.keyPoints) &&
    Array.isArray(value.entities) &&
    value.entities.every(
      (entity) =>
        isRecord(entity) &&
        typeof entity.name === "string" &&
        typeof entity.type === "string",
    ) &&
    isStringArray(value.actionItems) &&
    isStringArray(value.risks) &&
    isStringArray(value.openQuestions)
  );
}

export function isChatMessage(value: unknown): value is ChatMessage {
  return (
    isRecord(value) &&
    (value.role === "user" || value.role === "assistant") &&
    typeof value.content === "string" &&
    (value.createdAt === undefined || typeof value.createdAt === "string")
  );
}

export function isCategory(value: unknown): value is Category {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.name === "string" &&
    (value.description === undefined ||
      value.description === null ||
      typeof value.description === "string")
  );
}

export function isSavedDocument(value: unknown): value is SavedDocument {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.title === "string" &&
    typeof value.file_name === "string" &&
    typeof value.file_type === "string" &&
    (typeof value.category_id === "string" || value.category_id === null) &&
    typeof value.created_at === "string" &&
    (value.document_text === undefined ||
      typeof value.document_text === "string") &&
    (value.analysis === undefined ||
      value.analysis === null ||
      isAnalysisDraft(value.analysis))
  );
}
