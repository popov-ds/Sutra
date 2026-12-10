import type { MeResponse } from "../api.js";
import { subscribeData } from "../data/events.js";
import { getLocalDb } from "../db/localDb.js";
import { attachCloudSyncRealtime } from "./cloudRealtime.js";
import { getSupabase, runCloudSync, runCloudSyncPull } from "./cloudSync.js";
import { fetchServerSyncRevision, loadLocalSyncRevision } from "./syncRevision.js";

const DEBOUNCE_MS = 400;
const REVISION_POLL_MS = 5000;

let profile: MeResponse | null = null;
let signedIn = false;
let debounceTimer: ReturnType<typeof setTimeout> | null = null;
let remotePullTimer: ReturnType<typeof setTimeout> | null = null;
let revisionPollTimer: ReturnType<typeof setInterval> | null = null;
let onVisibilityForRevision: (() => void) | null = null;
let syncRunning = false;
let pendingAfterRun = false;
let pendingPullAfterRun = false;
let detachRealtime: (() => void) | null = null;

function canAutoSync(): boolean {
  return (
    profile?.tier === "pro" &&
    signedIn &&
    Boolean(profile.supabaseUrl && profile.supabaseAnonKey)
  );
}

function clearDebounce(): void {
  if (debounceTimer != null) {
    clearTimeout(debounceTimer);
    debounceTimer = null;
  }
}

function clearRemotePullDebounce(): void {
  if (remotePullTimer != null) {
    clearTimeout(remotePullTimer);
    remotePullTimer = null;
  }
}

function clearRealtime(): void {
  if (detachRealtime) {
    detachRealtime();
    detachRealtime = null;
  }
}

function clearRevisionWatch(): void {
  if (revisionPollTimer != null) {
    clearInterval(revisionPollTimer);
    revisionPollTimer = null;
  }
  if (onVisibilityForRevision) {
    document.removeEventListener("visibilitychange", onVisibilityForRevision);
    onVisibilityForRevision = null;
  }
}

function scheduleAutoSync(delayMs = DEBOUNCE_MS): void {
  if (!canAutoSync()) return;
  clearDebounce();
  debounceTimer = setTimeout(() => {
    debounceTimer = null;
    void runAutoSync();
  }, delayMs);
}

function scheduleRemotePull(delayMs = DEBOUNCE_MS): void {
  if (!canAutoSync()) return;
  clearRemotePullDebounce();
  remotePullTimer = setTimeout(() => {
    remotePullTimer = null;
    void runAutoPull();
  }, delayMs);
}

async function runRevisionPullIfStale(): Promise<void> {
  if (!canAutoSync()) return;
  try {
    const supabase = getSupabase(profile!.supabaseUrl!, profile!.supabaseAnonKey!);
    const { data } = await supabase.auth.getSession();
    if (!data.session) return;
    const db = await getLocalDb();
    const local = loadLocalSyncRevision(db);
    const server = await fetchServerSyncRevision(supabase, data.session.user.id);
    if (server <= local) return;
    scheduleRemotePull(0);
  } catch (err) {
    console.warn("Cloud sync revision check failed", err);
  }
}

function startRevisionWatch(): void {
  clearRevisionWatch();
  if (!canAutoSync()) return;
  const tick = () => {
    if (document.visibilityState !== "visible") return;
    void runRevisionPullIfStale();
  };
  onVisibilityForRevision = tick;
  document.addEventListener("visibilitychange", tick);
  revisionPollTimer = setInterval(tick, REVISION_POLL_MS);
  tick();
}

async function runAutoPull(): Promise<void> {
  if (!canAutoSync()) return;
  if (syncRunning) {
    pendingPullAfterRun = true;
    return;
  }
  syncRunning = true;
  try {
    const supabase = getSupabase(profile!.supabaseUrl!, profile!.supabaseAnonKey!);
    await runCloudSyncPull(supabase);
  } catch (err) {
    console.warn("Cloud sync pull failed", err);
  } finally {
    syncRunning = false;
    if (pendingPullAfterRun) {
      pendingPullAfterRun = false;
      void runAutoPull();
    }
  }
}

async function runAutoSync(): Promise<void> {
  if (!canAutoSync()) return;
  if (syncRunning) {
    pendingAfterRun = true;
    return;
  }
  syncRunning = true;
  try {
    const supabase = getSupabase(profile!.supabaseUrl!, profile!.supabaseAnonKey!);
    await runCloudSync(supabase);
  } catch (err) {
    console.warn("Cloud sync failed", err);
  } finally {
    syncRunning = false;
    if (pendingAfterRun) {
      pendingAfterRun = false;
      void runAutoSync();
    } else if (pendingPullAfterRun) {
      pendingPullAfterRun = false;
      void runAutoPull();
    }
  }
}

async function setupRealtime(): Promise<void> {
  clearRealtime();
  if (!canAutoSync()) return;
  const supabase = getSupabase(profile!.supabaseUrl!, profile!.supabaseAnonKey!);
  const { data } = await supabase.auth.getSession();
  const userId = data.session?.user?.id;
  if (!userId) return;
  detachRealtime = attachCloudSyncRealtime(supabase, userId, () => scheduleRemotePull());
}

/** Pro + Supabase: локальный sync, Realtime и проверка revision при активации. */
export function configureProSync(me: MeResponse, cloudSignedIn: boolean): void {
  profile = me;
  signedIn = cloudSignedIn;
  clearRealtime();
  clearRevisionWatch();
  if (canAutoSync()) {
    scheduleAutoSync(0);
    void setupRealtime();
    startRevisionWatch();
  }
}

subscribeData(() => scheduleAutoSync());