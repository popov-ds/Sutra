import type { SupabaseClient } from '@supabase/supabase-js';

import { SYNC_ENTITIES } from '@/sync/syncRecords';

const DEBOUNCE_MS = 400;

/** Realtime postgres_changes → debounced pull на других устройствах. */
export function attachCloudSyncRealtime(
  supabase: SupabaseClient,
  userId: string,
  onRemoteEvent: () => void,
): () => void {
  let debounce: ReturnType<typeof setTimeout> | null = null;
  const schedule = () => {
    if (debounce != null) clearTimeout(debounce);
    debounce = setTimeout(() => {
      debounce = null;
      onRemoteEvent();
    }, DEBOUNCE_MS);
  };

  const channel = supabase.channel(`sutra-crm-sync:${userId}`);
  for (const table of SYNC_ENTITIES) {
    channel.on(
      'postgres_changes',
      { event: '*', schema: 'public', table, filter: `user_id=eq.${userId}` },
      schedule,
    );
  }
  channel.on(
    'postgres_changes',
    { event: '*', schema: 'public', table: 'user_sync_state', filter: `user_id=eq.${userId}` },
    schedule,
  );

  channel.subscribe((status) => {
    if (status === 'CHANNEL_ERROR') {
      console.warn('Cloud sync realtime: channel error');
    }
  });

  return () => {
    if (debounce != null) clearTimeout(debounce);
    void supabase.removeChannel(channel);
  };
}