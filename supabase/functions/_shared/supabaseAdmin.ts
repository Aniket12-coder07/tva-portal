import { createClient, SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.47.10';

export function getAdminClient(): SupabaseClient {
  const url = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !serviceKey) {
    throw new Error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY');
  }
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function requireUser(req: Request, admin: SupabaseClient) {
  const authHeader = req.headers.get('Authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data.user) {
    return null;
  }
  return data.user;
}

export async function requireOwner(req: Request, admin: SupabaseClient) {
  const user = await requireUser(req, admin);
  if (!user) return null;

  const { data: staffRow, error } = await admin
    .from('staff')
    .select('user_id, role')
    .eq('user_id', user.id)
    .maybeSingle();

  if (error || !staffRow || staffRow.role !== 'owner') {
    return null;
  }
  return user;
}

export async function hashAccessCode(rawCode: string): Promise<string> {
  const pepper = Deno.env.get('ACCESS_CODE_PEPPER') ?? '';
  const normalized = rawCode.trim().toUpperCase();
  const data = new TextEncoder().encode(`${pepper}:${normalized}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}
