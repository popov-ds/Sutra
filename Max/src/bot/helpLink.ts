import { config } from "../config.js";

export function helpConfigured(): boolean {
  return config.publicBaseUrl.startsWith("https://");
}

export function helpPageUrl(): string {
  return `${config.publicBaseUrl}/help/`;
}