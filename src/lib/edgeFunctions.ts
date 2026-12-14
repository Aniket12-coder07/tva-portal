import { supabase } from './supabase';

export async function callEdgeFunction<T = Record<string, unknown>>(
  name: string,
  body: unknown,
  options?: { requireAuth?: boolean; isFormData?: boolean }
): Promise<{ ok: boolean; status: number; data?: T; error?: string }> {
  const baseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
  const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

  if (!baseUrl || !anonKey) {
    return { ok: false, status: 500, error: 'Supabase environment not configured.' };
  }

  const headers: Record<string, string> = {
    apikey: anonKey,
  };

  if (!options?.isFormData) {
    headers['Content-Type'] = 'application/json';
  }

  if (options?.requireAuth && supabase) {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (!token) {
      return { ok: false, status: 401, error: 'Session expired. Please sign in again.' };
    }
    headers['Authorization'] = `Bearer ${token}`;
  }

  try {
    const res = await fetch(`${baseUrl}/functions/v1/${name}`, {
      method: 'POST',
      headers,
      body: options?.isFormData ? (body as FormData) : JSON.stringify(body ?? {}),
    });

    const parsed = (await res.json().catch(() => ({}))) as T & { error?: string };
    if (!res.ok || parsed?.error) {
      return {
        ok: false,
        status: res.status,
        data: parsed,
        error: parsed?.error ?? `Request failed (${res.status})`,
      };
    }

    return { ok: true, status: res.status, data: parsed };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      error:
        err instanceof Error
          ? `Network error calling ${name}: ${err.message}`
          : `Failed to reach Edge Function "${name}". Make sure it is deployed.`,
    };
  }
}
