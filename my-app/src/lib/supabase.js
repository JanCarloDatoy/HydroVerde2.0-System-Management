import { createClient } from '@supabase/supabase-js';

// Optional: only used to receive live sensor readings via Supabase Realtime.
// Auth stays with the Django backend, so no Supabase session is stored.
const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

export const READINGS_TABLE = process.env.EXPO_PUBLIC_SUPABASE_READINGS_TABLE ?? 'sensors_reading';

export const supabase =
  url && key
    ? createClient(url, key, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      })
    : null;

export async function getSupabaseReadingHistory(limit = 1000) {
  if (!supabase) return [];

  const { data, error } = await supabase
    .from(READINGS_TABLE)
    .select('*')
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error) throw new Error(`Could not load Supabase readings: ${error.message}`);
  return data ?? [];
}
