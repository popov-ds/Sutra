import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useRef, useState } from 'react';

import { subscribeData } from '@/data/events';
import { loadSession } from '@/data/syncAuth';
import { runCloudSync, runCloudSyncPull } from '@/data/subscription';
import { getSupabase } from '@/lib/supabase';
import { isSupabaseConfigured } from '@/lib/supabaseConfig';
import { useSubscription } from '@/subscription/SubscriptionProvider';
import { attachCloudSyncRealtime } from '@/sync/cloudRealtime';

const SYNC_DEBOUNCE_MS = 1500;
const REMOTE_PULL_DEBOUNCE_MS = 400;

export function ProSync() {
  const db = useSQLiteContext();
  const { isPro } = useSubscription();
  const [cloudSignedIn, setCloudSignedIn] = useState(false);
  const syncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pullTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const syncTailRef = useRef<Promise<void>>(Promise.resolve());
  const detachRealtimeRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!isSupabaseConfigured()) {
      setCloudSignedIn(false);
      return;
    }
    void loadSession().then((session) => setCloudSignedIn(Boolean(session?.user)));
    const { data } = getSupabase().auth.onAuthStateChange((_event, session) => {
      setCloudSignedIn(Boolean(session?.user));
    });
    return () => {
      data.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!isPro || !cloudSignedIn) {
      detachRealtimeRef.current?.();
      detachRealtimeRef.current = null;
      return;
    }

    const logSyncError = (error: unknown) => {
      console.warn('Cloud sync failed', error);
    };

    const runSync = () => runCloudSync(db).catch(logSyncError);

    const runPull = () => runCloudSyncPull(db).catch(logSyncError);

    const scheduleSync = () => {
      if (syncTimerRef.current) clearTimeout(syncTimerRef.current);
      syncTimerRef.current = setTimeout(() => {
        syncTimerRef.current = null;
        syncTailRef.current = syncTailRef.current.then(runSync).catch(logSyncError);
      }, SYNC_DEBOUNCE_MS);
    };

    const scheduleRemotePull = () => {
      if (pullTimerRef.current) clearTimeout(pullTimerRef.current);
      pullTimerRef.current = setTimeout(() => {
        pullTimerRef.current = null;
        syncTailRef.current = syncTailRef.current.then(runPull).catch(logSyncError);
      }, REMOTE_PULL_DEBOUNCE_MS);
    };

    void loadSession().then((session) => {
      const userId = session?.user?.id;
      if (!userId) return;
      detachRealtimeRef.current?.();
      detachRealtimeRef.current = attachCloudSyncRealtime(getSupabase(), userId, scheduleRemotePull);
    });

    syncTailRef.current = syncTailRef.current.then(runSync).catch(logSyncError);

    const unsubscribe = subscribeData(scheduleSync);

    return () => {
      unsubscribe();
      detachRealtimeRef.current?.();
      detachRealtimeRef.current = null;
      if (syncTimerRef.current) {
        clearTimeout(syncTimerRef.current);
        syncTimerRef.current = null;
      }
      if (pullTimerRef.current) {
        clearTimeout(pullTimerRef.current);
        pullTimerRef.current = null;
      }
    };
  }, [db, isPro, cloudSignedIn]);

  return null;
}