// The slides as HTML pages from Meter's store kit, with no files, network or Chrome: what Meter's console shows
// as the store preview. Each page is the same one render.mjs screenshots, so the preview is the upload.
import { CSS, TRANSLATIONS } from './assets.mjs'
import { checkStrings, composeSlide, context, SLIDES } from './compose.mjs'
import { DEVICES, LOCALES } from './locales.mjs'
import { fleetFromKit, screenshotLocale } from './store-kit.mjs'

export { DEVICES, LOCALES, SLIDES, screenshotLocale }

/**
 * Every slide for a kit as standalone HTML at the device's pixel size. `locale` is a screenshot language
 * (`es`) or an App Store locale (`es-MX`, `es-ES`), which shows the slides its listing would. Throws with the
 * kit issue when the fleet has no city or no ride options. Warnings say what was filled in for the fleet.
 */
export function previewSlides({ kit, locale = 'en', device = 'iphone-6.9' }) {
  const code = LOCALES[locale] ? locale : screenshotLocale(locale)
  const size = DEVICES[device]
  if (!size) throw Error(`Unknown device "${device}". Known: ${Object.keys(DEVICES).join(', ')}`)
  if (!kit?.fleet?.rides?.length) throw Error('The fleet has no ride options (kit issue no_rides).')
  const { fleet, warnings } = fleetFromKit(kit)
  const strings = checkStrings(TRANSLATIONS.en, TRANSLATIONS[code], code)
  const ctx = context({ fleet, strings, code })
  return {
    locale: code,
    width: size.width,
    height: size.height,
    warnings,
    slides: SLIDES.map((slide) => ({
      id: slide.id,
      html: composeSlide({ slide, ctx, device: size, css: CSS }),
    })),
  }
}
