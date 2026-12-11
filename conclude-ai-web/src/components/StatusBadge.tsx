"use client";

import { useCallback, useEffect, useState } from "react";
import { fetchWithSupabaseSession } from "@/lib/supabase/browser";
import type { HealthResponse, ThemeState } from "@/types/conclude";
import { isRecord } from "@/types/conclude";

const STORAGE_KEY = "conclude-theme";
const UNAVAILABLE_HEALTH: HealthResponse = {
  ocr: { state: "offline", latencyMs: null },
  llm: { state: "offline", latencyMs: null },
  supabase: { state: "offline", latencyMs: null },
  model: "MODEL UNAVAILABLE",
  configuredModel: null,
  fallbackModel: null,
  activeModel: null,
  checkedAt: "",
};

function isHealthResponse(value: unknown): value is HealthResponse {
  if (!isRecord(value)) return false;
  const isService = (service: unknown) =>
    isRecord(service) &&
    (service.state === "online" ||
      service.state === "offline" ||
      service.state === "unknown") &&
    (typeof service.latencyMs === "number" || service.latencyMs === null);
  const isOptionalModel = (model: unknown) =>
    model === undefined || model === null || typeof model === "string";
  return (
    isService(value.ocr) &&
    isService(value.llm) &&
    isService(value.supabase) &&
    typeof value.model === "string" &&
    isOptionalModel(value.configuredModel) &&
    isOptionalModel(value.fallbackModel) &&
    isOptionalModel(value.activeModel) &&
    typeof value.checkedAt === "string"
  );
}

export default function StatusBadge() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [theme, setTheme] = useState<ThemeState | null>(null);

  const refreshHealth = useCallback(async () => {
    try {
      const response = await fetchWithSupabaseSession("/api/health", {
        cache: "no-store",
      });
      const value: unknown = await response.json();
      if (!response.ok || !isHealthResponse(value)) {
        throw new Error("Health response did not match the status contract.");
      }
      setHealth(value);
    } catch {
      setHealth(UNAVAILABLE_HEALTH);
    }
  }, []);

  useEffect(() => {
    const themeTimer = window.setTimeout(() => {
      setTheme(
        document.documentElement.dataset.theme === "dark" ? "dark" : "light",
      );
    }, 0);
    const healthTimer = window.setTimeout(() => void refreshHealth(), 0);
    const timer = window.setInterval(() => void refreshHealth(), 30_000);
    return () => {
      window.clearTimeout(themeTimer);
      window.clearTimeout(healthTimer);
      window.clearInterval(timer);
    };
  }, [refreshHealth]);

  function toggleTheme() {
    const next: ThemeState = theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    document.documentElement.classList.toggle("dark", next === "dark");
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // The current page still adopts the selected theme when storage is unavailable.
    }
    setTheme(next);
  }

  const items = [
    { label: "OCR", status: health?.ocr },
    {
      label:
        health?.activeModel ??
        health?.configuredModel ??
        health?.fallbackModel ??
        health?.model ??
        "MODEL",
      status: health?.llm,
    },
    { label: "SUPABASE", status: health?.supabase },
  ];

  return (
    <div className="top-status" aria-label="Service status and appearance">
      {items.map(({ label, status }) => (
        <div className="service-indicator" key={label} title={status?.message}>
          <span
            className={`status-dot ${status?.state ?? "unknown"}`}
            aria-hidden="true"
          />
          <span className="mono service-label">{label}</span>
          <span className="mono service-state">
            {status?.state === "online"
              ? `${status.statusCode ?? "UP"} / ${status.latencyMs === null ? "—" : `${status.latencyMs}MS`}`
              : status?.state === "offline"
                ? status.statusCode
                  ? `ERR ${status.statusCode}`
                  : "DOWN"
                : "CHECKING"}
          </span>
        </div>
      ))}
      <button
        className="theme-toggle"
        type="button"
        aria-pressed={theme === "dark"}
        aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
        onClick={toggleTheme}
      >
        <span aria-hidden="true">{theme === "dark" ? "◐" : "◑"}</span>
        {theme === "dark" ? "LIGHT" : "DARK"}
      </button>
    </div>
  );
}