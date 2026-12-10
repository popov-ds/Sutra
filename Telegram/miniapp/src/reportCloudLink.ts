import type { Session, SupabaseClient, User } from "@supabase/supabase-js";
import { registerCloudLink } from "./cloudLinkApi.js";

export type ReportCloudLinkOptions = {
  session?: Session | null;
  user?: User | null;
  cloudEmail?: string | null;
};

export async function reportCloudLinkToBot(
  supabase: SupabaseClient,
  options?: ReportCloudLinkOptions,
): Promise<void> {
  const session = options?.session ?? (await supabase.auth.getSession()).data.session ?? null;
  const user = options?.user ?? session?.user ?? null;
  const userId = user?.id ?? null;
  const cloudEmail = options?.cloudEmail ?? user?.email ?? null;

  if (!userId) {
    throw new Error("supabase_no_session");
  }

  await registerCloudLink({
    supabaseUserId: userId,
    cloudEmail,
  });
}

/** Явный сброс привязки (не вызывать при обычном signOut — гоняет запросы с входом). */
export async function clearCloudLinkOnBot(): Promise<void> {
  await registerCloudLink({ supabaseUserId: null, cloudEmail: null });
}