/** Локальный снимок SQLite в IndexedDB не читается (типично sqlite «internal error»). */
export class LocalDbCorruptError extends Error {
  readonly code = "local_db_corrupt" as const;

  constructor(message = "local_db_corrupt", options?: ErrorOptions) {
    super(message, options);
    this.name = "LocalDbCorruptError";
  }
}

const CORRUPT_MESSAGE_RE =
  /internal error|malformed|not a database|database disk image|database corruption|SQLITE_CORRUPT|SQLITE_NOTADB/i;

export function isLikelyCorruptLocalDbError(err: unknown): boolean {
  if (err instanceof LocalDbCorruptError) return true;
  if (err instanceof Error && CORRUPT_MESSAGE_RE.test(err.message)) return true;
  const cause = err instanceof Error ? err.cause : undefined;
  if (cause) return isLikelyCorruptLocalDbError(cause);
  return false;
}