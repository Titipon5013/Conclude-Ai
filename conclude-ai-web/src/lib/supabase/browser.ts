"use client";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getSupabasePublicConfig } from "@/lib/config";

let client: SupabaseClient | null = null;

function getClient(): SupabaseClient {
  if (client) return client;
  const { url, key } = getSupabasePublicConfig();
  client = createClient(url, key, {
    auth: {
      autoRefreshToken: true,
      detectSessionInUrl: true,
      persistSession: true,
    },
  });
  return client;
}

export async function fetchWithSupabaseSession(
  input: RequestInfo | URL,
  init: RequestInit = {},
): Promise<Response> {
  const { data, error } = await getClient().auth.getSession();
  if (error) {
    throw new Error("Could not read the active Supabase session.");
  }

  const headers = new Headers(init.headers);
  if (data.session?.access_token) {
    headers.set("Authorization", `Bearer ${data.session.access_token}`);
  }
  return fetch(input, { ...init, headers });
}
