import { apiUrl, buildTelegramApiAuth, resolveTelegramAuth } from "./tgBridge.js";

async function sleep(ms: number): Promise<void> {
  await new Promise((r) => setTimeout(r, ms));
}

let linkChain: Promise<void> = Promise.resolve();

async function readApiError(res: Response): Promise<string> {
  try {
    const body = (await res.json()) as { error?: string };
    if (body.error === "pro_required") return "pro_required";
    if (body.error === "invalid_supabase_user_id") return "invalid_supabase_user_id";
    if (body.error === "cloud_link_failed") return "cloud_link_failed";
    if (body.error === "supabase_user_not_found_for_email") return "supabase_user_not_found_for_email";
    if (body.error === "missing_cloud_identity") return "missing_cloud_identity";
    if (body.error === "settings_row_not_found") return "settings_row_not_found";
  } catch {
    /* ignore */
  }
  return `http_${res.status}`;
}

async function registerCloudLinkOnce(link: {
  supabaseUserId: string | null;
  cloudEmail?: string | null;
}): Promise<void> {
  let lastStatus = 0;
  for (let attempt = 0; attempt < 8; attempt++) {
    const { initData, launch } = await resolveTelegramAuth();
    if (!initData && !launch) {
      await sleep(150);
      continue;
    }

    const { headers, search } = buildTelegramApiAuth(initData, launch);
    headers["Content-Type"] = "application/json";
    const q = search ? `?${search}` : "";

    const res = await fetch(apiUrl(`/api/me/cloud${q}`), {
      method: "POST",
      headers,
      credentials: "same-origin",
      body: JSON.stringify(link),
    });
    lastStatus = res.status;

    if (res.status === 204 || res.ok) return;
    if (res.status === 401) {
      await sleep(150);
      continue;
    }

    throw new Error(await readApiError(res));
  }

  throw new Error(lastStatus === 401 ? "open_from_telegram" : "cloud_link_failed");
}

/** Связать Supabase user id с Telegram-аккаунтом для утреннего дайджеста в чате. */
export function registerCloudLink(link: {
  supabaseUserId: string | null;
  cloudEmail?: string | null;
}): Promise<void> {
  const run = linkChain.then(() => registerCloudLinkOnce(link));
  linkChain = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}