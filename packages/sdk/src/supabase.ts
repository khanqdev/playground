import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Tạo client Supabase từ biến môi trường Vite.
 * Trả về null khi chưa cấu hình, để app vẫn chạy được ở chế độ khách.
 */
export function createSupabase(
  url = import.meta.env.VITE_SUPABASE_URL as string | undefined,
  anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined,
): SupabaseClient | null {
  if (!url || !anonKey) return null;
  return createClient(url, anonKey);
}

export type { SupabaseClient };
