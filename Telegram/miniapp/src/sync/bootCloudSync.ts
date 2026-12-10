import type { MeResponse } from "../api.js";
import { emitDataChanged } from "../data/events.js";
import { getSupabase, runCloudSyncPull, runCloudSyncPush } from "./cloudSync.js";

/** Pro + облако: быстрый pull до UI, push — в фоне (не блокируем открытие CRM). */
export async function syncCloudOnCrmBoot(me: MeResponse, cloudSignedIn: boolean): Promise<void> {
  if (me.tier !== "pro" || !cloudSignedIn || !me.supabaseUrl || !me.supabaseAnonKey) return;
  const supabase = getSupabase(me.supabaseUrl, me.supabaseAnonKey);
  const { data, error } = await supabase.auth.getSession();
  if (error || !data.session) return;

  await runCloudSyncPull(supabase);

  void runCloudSyncPush(supabase)
    .then((pushed) => {
      if (pushed > 0) emitDataChanged();
    })
    .catch((err) => console.warn("boot cloud push:", err));
}