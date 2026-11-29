import type { AppLanguage } from '@/i18n/language';
import { supportTicketsApiUrl } from '@/lib/supportLinks';

export type SupportTicketPayload = {
  email: string;
  subject: string;
  message: string;
  language: AppLanguage;
};

type TicketApiError = 'invalid_email' | 'message_required' | 'server_error';

export async function submitSupportTicket(payload: SupportTicketPayload): Promise<{ id: string }> {
  const res = await fetch(supportTicketsApiUrl(), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      product_id: 'Sutra',
      source: 'Android',
      user_id: '',
      email: payload.email.trim().toLowerCase(),
      subject: payload.subject.trim(),
      message: payload.message.trim(),
      lang: payload.language === 'en' ? 'en' : 'ru',
    }),
  });

  const data = (await res.json().catch(() => ({}))) as { error?: TicketApiError; id?: string };

  if (!res.ok) {
    const code = data.error;
  if (code === 'invalid_email') throw new SupportSubmitError('invalid_email');
    if (code === 'message_required') throw new SupportSubmitError('message_required');
    throw new SupportSubmitError('network');
  }

  return { id: String(data.id ?? '') };
}

export class SupportSubmitError extends Error {
  constructor(readonly code: 'invalid_email' | 'message_required' | 'network') {
    super(code);
    this.name = 'SupportSubmitError';
  }
}

export function isValidSupportEmail(email: string): boolean {
  const v = email.trim();
  return v.includes('@') && v.includes('.');
}