import type { Language } from "./resources";

export const LANGUAGE_STORAGE_KEY = "tradenova.language";
export const DEFAULT_LANGUAGE: Language = "en";

export type LanguageStorage = Pick<Storage, "getItem" | "setItem">;

export function isLanguage(value: unknown): value is Language {
  return value === "en" || value === "ko";
}

export function resolveBrowserLanguage(browserLanguage?: string | null): Language {
  const normalized = browserLanguage?.trim().toLowerCase();
  return normalized === "ko" || normalized?.startsWith("ko-")
    ? "ko"
    : DEFAULT_LANGUAGE;
}

export function resolveInitialLanguage(
  storage?: Pick<Storage, "getItem"> | null,
  browserLanguage?: string | null,
): Language {
  try {
    const stored = storage?.getItem(LANGUAGE_STORAGE_KEY);
    if (isLanguage(stored)) return stored;
  } catch {
    // Browser language remains available when storage is blocked.
  }

  return resolveBrowserLanguage(browserLanguage);
}

export function persistLanguage(storage: LanguageStorage | null | undefined, language: Language) {
  try {
    storage?.setItem(LANGUAGE_STORAGE_KEY, language);
  } catch {
    // Storage can be unavailable in privacy mode. The in-memory selection still works.
  }
}
