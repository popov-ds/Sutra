import { config } from "../config.js";

export function miniAppConfigured(): boolean {
  const base = config.publicBaseUrl.trim();
  return base.length > 0 && base.startsWith("https://");
}

export function miniAppSetupIssue(): "empty" | "no_https" | null {
  const base = config.publicBaseUrl.trim();
  if (!base) return "empty";
  if (!base.startsWith("https://")) return "no_https";
  return null;
}

export function miniAppUrl(routePath: string, launch?: string): string {
  const base = config.publicBaseUrl.replace(/\/$/, "");
  const path = routePath.replace(/^\//, "");
  const url = new URL(`${base}/miniapp/`);
  url.searchParams.set("route", path);
  if (launch) url.searchParams.set("launch", launch);
  return url.toString();
}

export function miniAppCrmUrl(launch?: string): string {
  return miniAppUrl("", launch);
}

export function mainMiniAppBotFatherUrl(): string {
  return miniAppCrmUrl();
}