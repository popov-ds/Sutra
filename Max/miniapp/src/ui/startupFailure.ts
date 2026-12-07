import { wipeLocalDbStorage } from "../db/localDb.js";
import { isLikelyCorruptLocalDbError } from "../db/localDbCorrupt.js";
import { type AppLanguage, strings } from "../i18n.js";

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function startupLanguage(lang?: AppLanguage): AppLanguage {
  if (lang === "en" || lang === "ru") return lang;
  return typeof navigator !== "undefined" && navigator.language.startsWith("en") ? "en" : "ru";
}

/** Ошибка при старте CRM: понятный экран восстановления или общее сообщение. */
export function showStartupFailure(screen: HTMLElement, err: unknown, lang?: AppLanguage): void {
  screen.classList.remove("screen--loading");
  document.querySelector(".tabs-primary")?.setAttribute("hidden", "true");

  const t = strings(startupLanguage(lang));
  const recovery = isLikelyCorruptLocalDbError(err);
  const detail =
    err instanceof Error && err.message && err.message !== "local_db_corrupt"
      ? err.message
      : null;

  if (recovery) {
    screen.innerHTML = `
      <div class="cloud-panel local-db-recovery">
        <p>${escapeHtml(t.localDbCorruptMessage)}</p>
        <p class="muted field-hint">${escapeHtml(t.localDbCorruptHint)}</p>
        ${detail ? `<p class="muted local-db-recovery__detail">${escapeHtml(detail)}</p>` : ""}
        <button type="button" class="cloud-btn cloud-btn--primary" id="local-db-reset">
          <span class="material-symbols-outlined" aria-hidden="true">refresh</span>
          <span>${escapeHtml(t.localDbCreateNew)}</span>
        </button>
      </div>
    `;
    screen.querySelector("#local-db-reset")!.addEventListener("click", () => {
      const btn = screen.querySelector("#local-db-reset") as HTMLButtonElement;
      btn.disabled = true;
      void wipeLocalDbStorage()
        .then(() => {
          location.reload();
        })
        .catch(() => {
          btn.disabled = false;
          screen.insertAdjacentHTML(
            "beforeend",
            `<p class="notice">${escapeHtml(t.localDbResetFailed)}</p>`,
          );
        });
    });
    return;
  }

  screen.innerHTML = `<p class="muted">${escapeHtml(t.cloudError(err))}</p>`;
}