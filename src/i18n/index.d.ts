export interface TranslatorOptions {
  locale?: string;
  fallbackLocale?: string;
  messages?: Record<string, Record<string, any>>;
  pluralRules?: (locale: string, count: number) => string;
}
export interface Translator {
  readonly locale: string;
  setLocale(nextLocale: string): void;
  addMessages(loc: string, dict: Record<string, any>): void;
  has(key: string, loc?: string): boolean;
  t(key: string, params?: Record<string, unknown>): string;
}
export function createTranslator(options?: TranslatorOptions): Translator;
export function formatRelativeTime(deltaMs: number, options?: { locale?: string; short?: boolean }): string;
