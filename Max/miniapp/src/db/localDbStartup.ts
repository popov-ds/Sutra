import type { MeResponse } from "../api.js";
import { getSupabase, runCloudSync } from "../sync/cloudSync.js";
import { getLocalDb, wipeLocalDbStorage } from "./localDb.js";
import { isLikelyCorruptLocalDbError } from "./localDbCorrupt.js";

/** Pro + активная сессия Supabase в Mini App — можно восстановить CRM из облака. */
export async function canRecoverLocalDbFromCloud(me: MeResponse): Promise<boolean> {
  if (me.tier !== "pro" || !me.supabaseUrl || !me.supabaseAnonKey) return false;
  const supabase = getSupabase(me.supabaseUrl, me.supabaseAnonKey);
  const { data, error } = await supabase.auth.getSession();
  return !error && Boolean(data.session);
}

async function recreateLocalDbAndPullFromCloud(me: MeResponse): Promise<void> {
  await wipeLocalDbStorage();
  await getLocalDb();
  const supabase = getSupabase(me.supabaseUrl!, me.supabaseAnonKey!);
  await runCloudSync(supabase);
}

/** Открыть локальную БД; при повреждении и облаке — тихо пересоздать и синхронизировать. */
export async function ensureLocalDbReady(me: MeResponse): Promise<void> {
  try {
    await getLocalDb();
  } catch (err) {
    if (!isLikelyCorruptLocalDbError(err) || !(await canRecoverLocalDbFromCloud(me))) {
      throw err;
    }
    await recreateLocalDbAndPullFromCloud(me);
  }
}

/** После падения на запросах к битой БД (Pro + облако). */
export async function tryRecoverCorruptLocalDbFromCloud(
  me: MeResponse,
  err: unknown,
): Promise<boolean> {
  if (!isLikelyCorruptLocalDbError(err) || !(await canRecoverLocalDbFromCloud(me))) {
    return false;
  }
  await recreateLocalDbAndPullFromCloud(me);
  return true;
}