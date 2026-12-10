import "../styles.css";
import type { MeResponse } from "./api.js";
import { fetchMe } from "./api.js";
import { subscribeData } from "./data/events.js";
import { persistDb } from "./db/localDb.js";
import { ensureLocalDbReady, tryRecoverCorruptLocalDbFromCloud } from "./db/localDbStartup.js";
import {
  dirViewToDataset,
  type DirScreen,
  renderDirectories,
} from "./directoriesView.js";
import { setAppLanguage } from "./localeContext.js";
import { type AppLanguage, strings, type UiStrings } from "./i18n.js";
import { deferRenderUntilBlur } from "./ui/editingGuard.js";
import { captureScrollPositions, restoreScrollPositions } from "./ui/scrollPreserve.js";
import { setPrimaryTabsVisible, setScreenLoading } from "./ui/loadingScreen.js";
import {
  showProCloudSyncWarningIfNeeded,
  updateCloudTabWarningStyle,
} from "./ui/proCloudSyncWarning.js";
import { showStartupFailure } from "./ui/startupFailure.js";
import { initTelegramWebApp } from "./tgBridge.js";
import { reportLocalClientCount } from "./reportLocalStats.js";
import { configureProSync } from "./sync/proSync.js";
import { syncCloudOnCrmBoot } from "./sync/bootCloudSync.js";
import { refreshCloudSession, renderCloudView } from "./views/cloudView.js";
import { type ClientsRoute, renderClientsView } from "./views/clientsView.js";
import { emptyPurchaseNewDraft, type PurchaseNewDraft } from "./views/purchaseNewView.js";
import { type TodayViewState, renderTodayView } from "./views/todayView.js";

const screen = document.getElementById("screen")!;
let t: UiStrings = strings("ru");

type PrimaryTab = "today" | "clients" | "directories" | "cloud";

let me: MeResponse;
let profileLanguage: AppLanguage | undefined;
let startupRetriedAfterCloudRecovery = false;
let primary: PrimaryTab = "today";
let todayState: TodayViewState = { day: todayIso() };
let clientQuery = "";
let clientsRoute: ClientsRoute = "list";
let dirView: DirScreen = "home";

let clientSearchDebounce: ReturnType<typeof setTimeout> | null = null;
let refocusClientSearch = false;

const CLIENT_SEARCH_DEBOUNCE_MS = 280;

const purchaseNewDrafts = new Map<string, PurchaseNewDraft>();

function purchaseDraftFor(clientId: string): PurchaseNewDraft {
  return purchaseNewDrafts.get(clientId) ?? emptyPurchaseNewDraft();
}

function setPurchaseDraft(clientId: string, draft: PurchaseNewDraft): void {
  purchaseNewDrafts.set(clientId, draft);
}

function isPurchaseNewRoute(): boolean {
  return typeof clientsRoute === "object" && clientsRoute !== null && "purchaseNew" in clientsRoute;
}

let cloudUi = {
  email: "",
  code: "",
  busy: false,
  notice: null as string | null,
  signedInEmail: null as string | null,
};

function todayIso(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function refreshProSyncContext(): void {
  configureProSync(me, Boolean(cloudUi.signedInEmail));
}

function patchCloudUi(patch: Partial<typeof cloudUi>): void {
  const prevSignedIn = cloudUi.signedInEmail;
  cloudUi = { ...cloudUi, ...patch };
  if (patch.signedInEmail !== undefined && patch.signedInEmail !== prevSignedIn) {
    refreshProSyncContext();
    updateCloudTabWarningStyle(me, cloudUi.signedInEmail);
  }
  if (primary !== "cloud") return;
  const run = () => void renderScreen();
  if (deferRenderUntilBlur(run)) return;
  run();
}

function setNavHighlight(): void {
  document.querySelectorAll("[data-primary]").forEach((el) => {
    el.classList.toggle("active", (el as HTMLElement).dataset.primary === primary);
  });
}

function syncCloudTabVisibility(profile: MeResponse): void {
  const cloudTab = document.querySelector<HTMLElement>('[data-primary="cloud"]');
  if (!cloudTab) return;
  const show = profile.tier === "pro";
  cloudTab.hidden = !show;
  cloudTab.toggleAttribute("aria-hidden", !show);
  cloudTab.disabled = !show;
  if (!show && primary === "cloud") primary = "today";
  updateCloudTabWarningStyle(profile, cloudUi.signedInEmail);
}

function applyLocale(lang: AppLanguage): void {
  t = strings(lang);
  setAppLanguage(lang);
  document.documentElement.lang = lang;
  const nav = document.querySelector(".tabs-primary");
  nav?.setAttribute("aria-label", t.navSections);
  const tabs: Array<{ key: PrimaryTab; label: string }> = [
    { key: "today", label: t.today },
    { key: "clients", label: t.clients },
    { key: "directories", label: t.directories },
    { key: "cloud", label: t.tabCloud },
  ];
  for (const { key, label } of tabs) {
    document.querySelector<HTMLElement>(`[data-primary="${key}"]`)?.setAttribute("aria-label", label);
  }
}

async function syncProfileFromServer(): Promise<void> {
  if (!me) return;
  const prev = me;
  const next = await fetchMe(prev.language);
  const langChanged = next.language !== prev.language;
  const tierChanged = next.tier !== prev.tier;
  me = next;
  if (langChanged) applyLocale(me.language);
  if (tierChanged) syncCloudTabVisibility(me);
  else updateCloudTabWarningStyle(me, cloudUi.signedInEmail);
  refreshProSyncContext();
  if (langChanged || tierChanged) await renderScreen();
}

async function renderScreen(): Promise<void> {
  const scrollBefore = captureScrollPositions(screen);
  screen.classList.remove("screen--loading");
  setNavHighlight();

  if (primary === "cloud" && me.tier !== "pro") {
    primary = "today";
  }

  if (primary === "today") {
    await renderTodayView(
      screen,
      me,
      t,
      todayState,
      (day) => {
        todayState = { day };
        void renderScreen();
      },
      (clientId) => {
        primary = "clients";
        clientsRoute = { edit: clientId };
        void renderScreen();
      },
    );
  } else if (primary === "clients") {
    await renderClientsView(
      screen,
      me,
      t,
      clientsRoute,
      clientQuery,
      (q) => {
        clientQuery = q;
        refocusClientSearch = document.activeElement?.id === "client-search";
        if (clientSearchDebounce) clearTimeout(clientSearchDebounce);
        clientSearchDebounce = setTimeout(() => {
          clientSearchDebounce = null;
          void renderScreen();
        }, CLIENT_SEARCH_DEBOUNCE_MS);
      },
      (route) => {
        clientsRoute = route;
        void renderScreen();
      },
      () => void renderScreen(),
      purchaseDraftFor,
      setPurchaseDraft,
    );
  } else if (primary === "cloud") {
    await renderCloudView(screen, me, t, cloudUi, patchCloudUi, () => {
      primary = "today";
      void renderScreen();
    }, { embedded: true });
  } else {
    screen.dataset.dirView = dirViewToDataset(dirView);
    await renderDirectories(
      screen,
      me,
      t,
      dirView,
      async (next) => {
        dirView = next;
        screen.dataset.dirView = dirViewToDataset(next);
        await renderScreen();
      },
      () => void renderScreen(),
    );
  }
  if (primary !== "cloud") {
    await persistDb();
    void reportLocalClientCount();
  }

  if (refocusClientSearch && primary === "clients" && clientsRoute === "list") {
    const el = document.getElementById("client-search") as HTMLInputElement | null;
    if (el) {
      el.focus();
      const len = el.value.length;
      el.setSelectionRange(len, len);
    }
    refocusClientSearch = false;
  } else {
    restoreScrollPositions(screen, scrollBefore);
  }
}

function refreshCrmFromDataEvent(): void {
  if (primary === "cloud") return;
  if (primary === "clients" && isPurchaseNewRoute()) return;
  const run = () => void renderScreen();
  if (deferRenderUntilBlur(run)) return;
  run();
}

async function showPrimary(tab: PrimaryTab): Promise<void> {
  primary = tab;
  if (tab === "directories") dirView = "home";
  if (tab === "clients") clientsRoute = "list";
  if (tab === "cloud") {
    if (me.tier !== "pro") {
      primary = "today";
      await renderScreen();
      return;
    }
    await refreshCloudSession(me, (email) => {
      cloudUi = { ...cloudUi, signedInEmail: email };
      refreshProSyncContext();
    });
  }
  await renderScreen();
}

let crmUiBound = false;

function bindCrmUiOnce(): void {
  if (crmUiBound) return;
  crmUiBound = true;
  subscribeData(refreshCrmFromDataEvent);
  document.querySelectorAll("[data-primary]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const tab = (btn as HTMLElement).dataset.primary as PrimaryTab;
      if (tab === "cloud" && (me.tier !== "pro" || (btn as HTMLElement).hidden)) return;
      void showPrimary(tab);
    });
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") return;
    void syncProfileFromServer()
      .then(async () => {
        updateCloudTabWarningStyle(me, cloudUi.signedInEmail);
        await showProCloudSyncWarningIfNeeded(t, me, cloudUi.signedInEmail);
        try {
          await syncCloudOnCrmBoot(me, Boolean(cloudUi.signedInEmail));
          await renderScreen();
        } catch {
          /* ignore */
        }
      })
      .catch(() => {});
  });
}

async function runCrmBoot(): Promise<void> {
  void reportLocalClientCount();
  let cloudSignedIn = false;
  await refreshCloudSession(me, (email) => {
    cloudSignedIn = Boolean(email);
    cloudUi = { ...cloudUi, signedInEmail: email };
    refreshProSyncContext();
  });
  try {
    await syncCloudOnCrmBoot(me, cloudSignedIn);
  } catch (err) {
    console.warn("boot cloud sync:", err);
  }
  refreshProSyncContext();
  bindCrmUiOnce();
  await renderScreen();
  setPrimaryTabsVisible(true);
  updateCloudTabWarningStyle(me, cloudUi.signedInEmail);
  await showProCloudSyncWarningIfNeeded(t, me, cloudUi.signedInEmail);
}

async function main(): Promise<void> {
  initTelegramWebApp();
  setPrimaryTabsVisible(false);
  setScreenLoading(screen, "ru");

  me = await fetchMe();
  profileLanguage = me.language;
  applyLocale(me.language);
  syncCloudTabVisibility(me);
  await ensureLocalDbReady(me);
  await runCrmBoot();
}

main().catch((err) => {
  void (async () => {
    if (
      !startupRetriedAfterCloudRecovery &&
      me &&
      (await tryRecoverCorruptLocalDbFromCloud(me, err))
    ) {
      startupRetriedAfterCloudRecovery = true;
      try {
        setScreenLoading(screen, profileLanguage ?? "ru");
        await runCrmBoot();
        return;
      } catch (retryErr) {
        showStartupFailure(screen, retryErr, profileLanguage);
        return;
      }
    }
    showStartupFailure(screen, err, profileLanguage);
  })();
});