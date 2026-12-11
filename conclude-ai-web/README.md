# Conclude AI Web

A Next.js App Router blueprint for document intake, structured analysis, saved history, and draft refinement. Service credentials and endpoints are provided by the project owner at runtime; adapters can be replaced without changing the UI or route contracts.

## Set up your services

1. Copy `.env.example` to `.env.local` and replace every placeholder with your own values. Keep `.env.local` local; `.gitignore` excludes it.
2. Configure an OCR service. Set `OCR_API_URL`, then set `OCR_HEALTH_PATH` and `OCR_EXTRACT_PATH` if your provider uses different paths. The current adapter expects a health endpoint returning a successful HTTP status, and a multipart `file` upload whose JSON response contains `text` or `extracted_text`. To use another provider's request or response format, replace the isolated implementation in `src/lib/ocr-client.ts`.
3. Configure an Ollama-compatible local LLM endpoint in `LLM_API_URL`; set `OLLAMA_MODEL` and optionally `OLLAMA_FALLBACK_MODEL` to models available on your endpoint. The adapter uses the non-streaming chat API and validates structured JSON before returning a draft. `DEFAULT_ANALYSIS_MODE` and `DEFAULT_LANGUAGE` control the prompt defaults.
4. Create a Supabase project. Run `supabase/schema.sql` in the Supabase SQL Editor (or apply it with the Supabase CLI) to create the profiles, categories, documents, analyses, chat sessions, chat messages, and RLS policies used by this app.
5. Set `NEXT_PUBLIC_SUPABASE_URL` and either `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` or `NEXT_PUBLIC_SUPABASE_ANON_KEY`. These are public client keys; never put a service-role key in the browser or this project. Configure your own sign-in flow to establish a Supabase session—the workbench forwards that session to its API routes but does not add sign-in screens.

`src/lib/config.ts` is the single source for environment parsing, defaults, and validation. Timeouts and the upload limit can also be adjusted with `OCR_REQUEST_TIMEOUT_MS`, `LLM_REQUEST_TIMEOUT_MS`, and `MAX_UPLOAD_MB`. The OCR client, LLM client, and Supabase adapter are isolated so provider-specific transport details can be changed independently.

## Run and validate

```bash
npm install
npm run dev
```

Run `npx tsc --noEmit`, `npm run lint`, and `npm run build` before committing or deploying.

## Manual end-to-end checks

1. Confirm the configured OCR endpoint and LLM model appear as online in the status bar.
2. Toggle Light/Dark, reload, and confirm the choice persists without a theme flash.
3. Upload one PDF, DOCX, Markdown, and TXT file. Confirm unsupported and over-limit files are rejected.
4. Confirm each upload creates a document and analysis row, then reopen it from history.
5. Ask a document question and request a draft refinement; verify chat messages are stored under the active user's session.
6. Repeat with a missing service URL, invalid session, and denied RLS policy to verify boundary errors remain structured and do not expose stack traces.
