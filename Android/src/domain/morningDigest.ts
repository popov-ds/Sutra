import { assertIsoDate, formatRuDateLong } from './dates';
import type { TaskCategory } from './types';

export const MORNING_DIGEST_HOUR = 9;
export const DIGEST_HORIZON_DAYS = 14;
/** Android NotificationCompat обрезает текст полей ~5120 символов. */
export const DIGEST_BODY_MAX_CHARS = 5000;

export type DigestTask = {
  clientName: string;
  title: string;
  category: TaskCategory;
  productName: string | null;
};

export function morningDigestMoment(day: string, hour = MORNING_DIGEST_HOUR): Date {
  const [year, month, date] = assertIsoDate(day).split('-').map(Number);
  return new Date(year, month - 1, date, hour, 0, 0, 0);
}

export function isDigestStillAhead(day: string, now: Date, hour = MORNING_DIGEST_HOUR): boolean {
  return morningDigestMoment(day, hour).getTime() > now.getTime();
}

type DigestCopy = {
  title: string;
  more: (count: number) => string;
};

function formatDigestLine(task: DigestTask): string {
  const product = task.productName ? `, ${task.productName}` : '';
  return `• ${task.clientName}${product}: ${task.title}`;
}

function moreLine(hidden: number, copy?: DigestCopy): string {
  return copy ? copy.more(hidden) : `• и ещё ${hidden}`;
}

/** Все касания дня; «и ещё N» только если тело не влезает в лимит ОС. */
export function buildMorningDigest(
  day: string,
  tasks: DigestTask[],
  copy?: DigestCopy,
): { title: string; body: string } | null {
  if (tasks.length === 0) return null;

  const allLines = tasks.map(formatDigestLine);
  const fullBody = allLines.join('\n');
  if (fullBody.length <= DIGEST_BODY_MAX_CHARS) {
    return {
      title: copy?.title ?? `Касания на ${formatRuDateLong(day)}`,
      body: fullBody,
    };
  }

  const lines: string[] = [];
  for (let i = 0; i < allLines.length; i += 1) {
    const hidden = allLines.length - i;
    const tail = hidden > 0 ? moreLine(hidden, copy) : '';
    const next = [...lines, allLines[i]].join('\n');
    const withTail = tail ? `${next}\n${tail}` : next;
    if (withTail.length > DIGEST_BODY_MAX_CHARS && lines.length > 0) {
      lines.push(moreLine(allLines.length - lines.length, copy));
      break;
    }
    lines.push(allLines[i]);
  }

  return {
    title: copy?.title ?? `Касания на ${formatRuDateLong(day)}`,
    body: lines.join('\n'),
  };
}
