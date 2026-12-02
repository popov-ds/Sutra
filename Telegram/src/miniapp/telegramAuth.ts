import { parse, validate } from "@telegram-apps/init-data-node";

const MAX_AUTH_AGE_SEC = 86400;

export type WebAppUser = {
  id: number;
  first_name?: string;
  language_code?: string;
};

export function validateWebAppInitData(
  initData: string,
  botToken: string,
): { user: WebAppUser; authDate: number } | null {
  const raw = initData.trim();
  const token = botToken.trim();
  if (!raw || !token) return null;
  try {
    validate(raw, token, { expiresIn: MAX_AUTH_AGE_SEC });
    const data = parse(raw);
    const id = data.user?.id;
    if (!id || !Number.isFinite(id)) return null;
    const authRaw = data.auth_date;
    const authDate =
      authRaw instanceof Date
        ? Math.floor(authRaw.getTime() / 1000)
        : typeof authRaw === "number"
          ? authRaw
          : Number(authRaw);
    if (!Number.isFinite(authDate) || authDate <= 0) return null;
    return {
      user: {
        id,
        first_name: data.user?.first_name,
        language_code: data.user?.language_code,
      },
      authDate,
    };
  } catch {
    return null;
  }
}

function pushInitData(out: string[], seen: Set<string>, raw: string | null | undefined): void {
  const v = raw?.trim();
  if (!v || seen.has(v)) return;
  seen.add(v);
  out.push(v);
}

export function collectInitDataCandidates(
  headers: Record<string, string | string[] | undefined>,
  bodyInitData?: string,
  queryString?: string,
): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  pushInitData(out, seen, bodyInitData);
  const h1 = headers["x-telegram-init-data"];
  if (typeof h1 === "string") pushInitData(out, seen, h1);
  const h2 = headers["telegram-init-data"];
  if (typeof h2 === "string") pushInitData(out, seen, h2);
  const auth = headers.authorization;
  if (typeof auth === "string" && auth.startsWith("tma ")) {
    pushInitData(out, seen, auth.slice(4));
  }
  if (queryString) {
    const q = new URLSearchParams(queryString);
    pushInitData(out, seen, q.get("initData"));
    pushInitData(out, seen, q.get("tgWebAppData"));
  }
  return out;
}

export function readInitDataFromRequest(
  headers: Record<string, string | string[] | undefined>,
  bodyInitData?: string,
  queryString?: string,
): string | null {
  return collectInitDataCandidates(headers, bodyInitData, queryString)[0] ?? null;
}