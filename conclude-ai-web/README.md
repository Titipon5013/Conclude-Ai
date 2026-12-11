# Conclude AI Web

Next.js App Router workbench for document intake, structured analysis, saved history, and draft refinement.

## Run locally

```bash
npm install
npm run dev
```

Set these values in `.env.local`:

| Variable | Purpose |
| --- | --- |
| `OCR_API_URL` or `NEXT_PUBLIC_OCR_API_URL` | OCR service base URL; defaults to `https://ocr-api.rush0100.com` |
| `LLM_API_URL` or `NEXT_PUBLIC_LLM_API_URL` | Ollama-compatible LLM service base URL; defaults to `https://llm-api.rush0100.com` |
| `OLLAMA_MODEL` | Model name; defaults to `qwen3-coder:30b-128k` |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` or `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Public Supabase key; a service-role key is not used |
| `OCR_REQUEST_TIMEOUT_MS`, `LLM_REQUEST_TIMEOUT_MS` | Optional service timeouts |
| `MAX_UPLOAD_MB` | Optional upload limit; defaults to 20 MB |

## Service contracts used

- OCR health: `GET {OCR_API_URL}/healthz`
- OCR extraction: `POST {OCR_API_URL}/extract` with multipart field `file`; response is JSON containing `text` or `extracted_text`.
- LLM health: `GET {LLM_API_URL}/api/tags`
- LLM request: `POST {LLM_API_URL}/api/chat` using Ollama's non-streaming chat shape. The response must contain `message.content`, which is JSON matching the analysis/refinement contract in `src/types/conclude.ts`.
- API errors use `{ "error": { "code": "...", "message": "...", "details": {} } }`.

The Supabase REST adapter uses the `categories`, `documents`, `analyses`, `chat_sessions`, and `chat_messages` tables. Its write/read mapping expects conventional `id`, `user_id`, `category_id`, `document_id`, `chat_session_id`, `file_name`, `file_type`, `document_text`, and timestamp fields, plus the snake_case analysis columns (`key_points`, `action_items`, `open_questions`). It forwards a verified Supabase session token from the browser and never uses a service-role key. Ensure the existing schema and RLS policies permit the authenticated user's category/history reads and document/analysis/chat writes. The browser adapter can reuse a Supabase session established by an existing sign-in flow; this workbench does not add sign-in or sign-up screens.

## Manual end-to-end checks

1. Start the app and confirm the OCR, model, and Supabase indicators reflect the configured services.
2. Switch between Light and Dark, reload, and confirm the selected theme is retained without a flash.
3. Upload a small `.pdf`, `.docx`, `.md`, and `.txt` file in turn; confirm unsupported/oversized files are rejected and each successful analysis is saved.
4. Open a saved document, edit and copy its draft, then ask a question and request a refinement; confirm chat history and analysis are persisted according to the active RLS policies.
5. Test without a valid Supabase session and with a deliberately unavailable upstream to confirm API errors are clear and contain no stack trace.

Run `npm run lint`, `npx tsc --noEmit`, and `npm run build` for local checks.
