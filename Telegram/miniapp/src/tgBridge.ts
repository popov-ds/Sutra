declare global {
  interface Window {
    Telegram?: {
      WebApp: {
        initData: string;
        ready: () => void;
        expand: () => void;
        close: () => void;
        setHeaderColor?: (color: string) => void;
        setBackgroundColor?: (color: string) => void;
        setBottomBarColor?: (color: string) => void;
        MainButton?: { hide: () => void };
        SecondaryButton?: { hide: () => void };
        BackButton?: {
          show: () => void;
          hide: () => void;
          onClick: (cb: () => void) => void;
          offClick: (cb: () => void) => void;
        };
      };
    };
    WebApp?: Window["Telegram"] extends { WebApp: infer W } ? W : never;
  }
}

const LAUNCH_KEY = "sutra_tg_launch";

function webApp() {
  return window.Telegram?.WebApp ?? window.WebApp;
}

/** Telegram Mini App: expand + цвета под CRM (без requestFullscreen). */
export function initTelegramWebApp(): void {
  const w = webApp();
  if (!w) return;
  w.ready?.();
  w.expand?.();
  const bg = "#f4f1ea";
  try {
    w.setHeaderColor?.(bg);
    w.setBackgroundColor?.(bg);
    w.setBottomBarColor?.(bg);
  } catch {
    /* ignore */
  }
  try {
    w.MainButton?.hide?.();
    w.SecondaryButton?.hide?.();
  } catch {
    /* ignore */
  }
}

export function bindCloudNativeBack(onClose: () => void): void {
  const bb = webApp()?.BackButton;
  if (!bb) return;
  bb.show();
  bb.onClick(() => {
    onClose();
    closeTelegramWebApp();
  });
}

export function closeTelegramWebApp(): void {
  try {
    webApp()?.close?.();
  } catch {
    /* ignore */
  }
  try {
    webApp()?.BackButton?.hide?.();
  } catch {
    /* ignore */
  }
}

function initDataFromSearch(): string {
  const q = new URLSearchParams(location.search);
  return (q.get("tgWebAppData") ?? q.get("initData") ?? "").trim();
}

function launchFromUrl(): string {
  const q = new URLSearchParams(location.search).get("launch")?.trim() ?? "";
  if (q) {
    sessionStorage.setItem(LAUNCH_KEY, q);
    return q;
  }
  return sessionStorage.getItem(LAUNCH_KEY) ?? "";
}

function readBridgeInitData(): string {
  const bridge = webApp()?.initData?.trim();
  if (bridge) return bridge;
  return initDataFromSearch();
}

export function isOpenedInsideTelegram(): boolean {
  if (webApp()?.initData?.trim()) return true;
  return Boolean(initDataFromSearch());
}

export async function resolveTelegramAuth(): Promise<{ initData: string; launch: string }> {
  initTelegramWebApp();
  for (let i = 0; i < 80; i++) {
    const launch = launchFromUrl();
    const initData = readBridgeInitData();
    if (initData || launch) return { initData, launch };
    await new Promise((r) => setTimeout(r, 125));
  }
  return { initData: readBridgeInitData(), launch: launchFromUrl() };
}

/** Заголовки и query для /api/* (как ожидает nginx: X-Telegram-Init-Data + launch/initData). */
export function apiUrl(path: string): string {
  const segment = path.startsWith("/") ? path : `/${path}`;
  return `${window.location.origin}${segment}`;
}

export function buildTelegramApiAuth(initData: string, launch: string): {
  headers: Record<string, string>;
  search: string;
} {
  const headers: Record<string, string> = {};
  if (initData) headers["X-Telegram-Init-Data"] = initData;
  const params = new URLSearchParams();
  if (launch) params.set("launch", launch);
  if (initData && initData.length < 1200) params.set("initData", initData);
  return { headers, search: params.toString() };
}

/** @deprecated alias */
export const initMaxWebApp = initTelegramWebApp;
export const closeMaxWebApp = closeTelegramWebApp;
export const isOpenedInsideMax = isOpenedInsideTelegram;
export const resolveMaxAuth = resolveTelegramAuth;