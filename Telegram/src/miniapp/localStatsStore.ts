/** Последний отчёт Mini App: сколько клиентов в локальной SQLite (IndexedDB) на устройстве. */
export type LocalStatsSnapshot = {
  clients: number;
  reportedAt: string;
};

const lastByTelegramUser = new Map<number, LocalStatsSnapshot>();

export function setLocalStats(telegramId: number, clients: number): void {
  lastByTelegramUser.set(telegramId, {
    clients: Math.max(0, Math.floor(clients)),
    reportedAt: new Date().toISOString(),
  });
}

export function getLocalStats(telegramId: number): LocalStatsSnapshot | null {
  return lastByTelegramUser.get(telegramId) ?? null;
}