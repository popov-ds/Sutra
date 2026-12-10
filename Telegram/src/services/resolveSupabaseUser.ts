import { getSupabaseAdmin } from "./supabaseAdmin.js";

/** Найти auth.users.id по email (service role), если клиент не прислал UUID. */
export async function resolveSupabaseUserIdByEmail(email: string): Promise<string | null> {
  const needle = email.trim().toLowerCase();
  if (!needle) return null;

  const admin = getSupabaseAdmin();
  let page = 1;
  for (;;) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw new Error(error.message);
    const hit = data.users.find((u) => (u.email ?? "").trim().toLowerCase() === needle);
    if (hit?.id) return hit.id;
    if (data.users.length < 200) break;
    page += 1;
    if (page > 50) break;
  }
  return null;
}