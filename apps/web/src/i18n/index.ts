import i18n from 'i18next';
import { initReactI18next, useTranslation } from 'react-i18next';
import LanguageDetector from 'i18next-browser-languagedetector';
import { useMemo } from 'react';
import { fmtCost, fmtDate, fmtDuration, fmtPct, fmtRelative, fmtTokens, fmtNumber } from '@asa/core';
import en from './locales/en.json';

export const LANGUAGES = [
  { code: 'en', name: 'English' },
  { code: 'zh-CN', name: '简体中文' },
  { code: 'hi', name: 'हिन्दी' },
  { code: 'es', name: 'Español' },
  { code: 'ar', name: 'العربية', rtl: true },
  { code: 'fr', name: 'Français' },
  { code: 'bn', name: 'বাংলা' },
  { code: 'pt-BR', name: 'Português (Brasil)' },
  { code: 'ru', name: 'Русский' },
  { code: 'ja', name: '日本語' },
  { code: 'de', name: 'Deutsch' },
  { code: 'ko', name: '한국어' },
] as const;

export type LangCode = (typeof LANGUAGES)[number]['code'];
const CODES = LANGUAGES.map((l) => l.code) as string[];

// Non-English locales are code-split and loaded on demand.
const loaders = import.meta.glob<{ default: Record<string, unknown> }>(['./locales/*.json', '!./locales/en.json']);

export function resolveLang(input?: string): LangCode {
  if (!input) return 'en';
  if (CODES.includes(input)) return input as LangCode;
  const base = input.split('-')[0].toLowerCase();
  if (base === 'zh') return 'zh-CN';
  if (base === 'pt') return 'pt-BR';
  return (CODES.find((c) => c.split('-')[0] === base) as LangCode) ?? 'en';
}

async function ensureLoaded(lng: LangCode) {
  if (lng === 'en' || i18n.hasResourceBundle(lng, 'translation')) return;
  const load = loaders[`./locales/${lng}.json`];
  if (!load) return;
  const mod = await load();
  i18n.addResourceBundle(lng, 'translation', mod.default, true, true);
}

function applyDocument(lng: LangCode) {
  const meta = LANGUAGES.find((l) => l.code === lng);
  document.documentElement.lang = lng;
  document.documentElement.dir = meta && 'rtl' in meta && meta.rtl ? 'rtl' : 'ltr';
}

export async function setLanguage(code: string) {
  const lng = resolveLang(code);
  await ensureLoaded(lng);
  await i18n.changeLanguage(lng);
  try {
    localStorage.setItem('asa-lang', lng);
  } catch {
    /* ignore */
  }
  applyDocument(lng);
}

export async function initI18n() {
  await i18n
    .use(LanguageDetector)
    .use(initReactI18next)
    .init({
      resources: { en: { translation: en } },
      fallbackLng: 'en',
      supportedLngs: CODES,
      nonExplicitSupportedLngs: false,
      interpolation: { escapeValue: false },
      detection: { order: ['localStorage', 'navigator'], lookupLocalStorage: 'asa-lang', caches: [] },
      returnNull: false,
    });
  const lng = resolveLang(i18n.language);
  await ensureLoaded(lng);
  if (i18n.language !== lng) await i18n.changeLanguage(lng);
  applyDocument(lng);
}

/** Locale-aware formatters bound to the current UI language. */
export function useFormat() {
  const { i18n: inst } = useTranslation();
  const lng = inst.language;
  return useMemo(
    () => ({
      lng,
      duration: (ms?: number) => fmtDuration(ms, lng),
      tokens: (n?: number) => fmtTokens(n, lng),
      cost: (n?: number) => fmtCost(n, lng),
      pct: (n: number) => fmtPct(n, lng),
      num: (n: number) => fmtNumber(n, lng),
      date: (ms?: number) => fmtDate(ms, lng),
      relative: (ms?: number) => fmtRelative(ms, lng),
      time: (ms?: number) => (ms ? new Date(ms).toLocaleTimeString(lng) : ''),
    }),
    [lng],
  );
}

export { i18n };
