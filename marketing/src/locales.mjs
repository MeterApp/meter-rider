// Languages the kit renders. `asc` is the App Store Connect localization the PNGs go to, `intl` the tag the
// formatters use. Each needs translations/<code>.json; en.json is the source.
export const LOCALES = {
  en: { asc: 'en-US', intl: 'en-US', name: 'English' },
  es: { asc: 'es-MX', intl: 'es-MX', name: 'Español' },
  de: { asc: 'de-DE', intl: 'de-DE', name: 'Deutsch' },
  ar: { asc: 'ar-SA', intl: 'ar', dir: 'rtl', name: 'العربية' },
  ja: { asc: 'ja', intl: 'ja-JP', name: '日本語' },
}

/** Accepts a translation code (de) or an App Store code (de-DE). */
export function resolveLocale(code) {
  if (LOCALES[code]) return code
  const hit = Object.entries(LOCALES).find(([, l]) => l.asc.toLowerCase() === code.toLowerCase())
  if (!hit) throw Error(`Unknown locale "${code}". Known: ${Object.keys(LOCALES).join(', ')}`)
  return hit[0]
}

// Phones scale by width against the 1320-wide design space, iPads by height against the 2868-tall one.
export const DEVICES = {
  'iphone-6.9': { width: 1320, height: 2868, fit: 'width', label: 'iPhone 6.9"' },
  'iphone-6.5': { width: 1284, height: 2778, fit: 'width', label: 'iPhone 6.5"' },
  'ipad-13': { width: 2064, height: 2752, fit: 'height', label: 'iPad 13"' },
}
export const DESIGN = { width: 1320, height: 2868 }
