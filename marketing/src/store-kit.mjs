// Turns Meter's store kit (GET /api/rider/fleets/{rider_pk_key}/store-kit) into what the stores take: a fleet
// file for the screenshots, App Store and Google Play metadata files, and the screenshot language each App
// Store locale shows. No I/O here, so every rule is tested without the network.
import { DRIVER_NAMES } from './compose.mjs'
import { LOCALES } from './locales.mjs'

export const KIT_VERSION = 1
export const KIT_KEY = /^rider_pk_[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i

/** Checks the parts of the kit this command reads, with the fleet's own words in the error. */
export function checkKit(kit) {
  if (!kit || typeof kit !== 'object') throw Error('The store kit is empty.')
  if (kit.version !== KIT_VERSION)
    throw Error(`Store kit version ${kit.version} is not supported (expected ${KIT_VERSION}).`)
  for (const key of ['fleet_id', 'fleet', 'links', 'ios', 'android'])
    if (kit[key] == null) throw Error(`The store kit has no "${key}".`)
  if (!Object.keys(kit.ios.localizations ?? {}).length)
    throw Error('The store kit has no App Store localizations.')
  if (!kit.fleet.rides?.length)
    throw Error(
      'The fleet has no ride options (kit issue no_rides). Add one in Meter before making a listing.',
    )
  return kit
}

/** A stable pick from a list by the fleet's name, so a fleet always gets the same stand-in driver. */
function hashPick(list, seed) {
  let h = 0
  for (const ch of seed) h = (h * 31 + ch.codePointAt(0)) >>> 0
  return list[h % list.length]
}

/**
 * The kit's `fleet` as a fleet file render.mjs accepts. The kit gives the fleet's service areas as
 * `story.past`; the other addresses in the phone come from those areas and the city unless `overrides`
 * names them. With no published driver a first name is picked for the screens. Warnings say what was filled.
 */
export function fleetFromKit(kit, overrides = {}) {
  const { story: storyOverride = {}, ...rest } = overrides
  const fleet = { ...kit.fleet, ...rest }
  const warnings = []
  if (!fleet.city)
    throw Error(
      'The fleet has no city (kit issue no_city). Set it in Meter, or pass --overrides with {"city": "…"}.',
    )
  const areas = (kit.fleet.story?.past ?? []).map((a) => a?.trim()).filter(Boolean)
  const given = { ...kit.fleet.story, ...storyOverride }
  const filled = []
  const fill = (key, value) => {
    if (given[key]?.trim?.()) return given[key]
    filled.push(key)
    return value
  }
  const pickup = fill('pickup', areas[0] ?? fleet.city)
  const dropoff = fill('dropoff', areas.find((a) => a !== pickup) ?? fleet.city)
  const story = {
    pickup,
    dropoff,
    home: fill('home', pickup),
    work: fill('work', areas.find((a) => a !== pickup && a !== dropoff) ?? dropoff),
    past: given.past?.length ? given.past : (filled.push('past'), [dropoff, pickup]),
  }
  if (filled.length)
    warnings.push(
      `Phone addresses (${filled.join(', ')}) come from the fleet's service areas and city; pass --overrides with "story" for real ones.`,
    )
  if (story.pickup === story.dropoff)
    warnings.push(
      'The trip in the phone starts and ends at the same place; pass --overrides with a "story" pickup and dropoff.',
    )
  let drivers = (fleet.drivers ?? []).filter((d) => d?.name?.trim())
  if (!drivers.length) {
    drivers = [{ name: hashPick(DRIVER_NAMES, fleet.name), vehicle: null, photo: null }]
    warnings.push(
      `The fleet published no drivers (kit issue no_drivers); the screens use the name ${drivers[0].name}.`,
    )
  }
  // render.mjs reads `vehicle` as an index into `vehicles`; a stale one would point at nothing.
  const count = (fleet.vehicles ?? []).length
  drivers = drivers.map((d) => ({
    ...d,
    vehicle: Number.isInteger(d.vehicle) && d.vehicle < count ? d.vehicle : null,
  }))
  if (!count)
    warnings.push(
      'The fleet published no cars (kit issue no_vehicles); each ride option is drawn by its shape.',
    )
  return { fleet: { ...fleet, drivers, story }, warnings }
}

const SCREENSHOT_LOCALES = Object.entries(LOCALES).map(([code, l]) => ({ code, asc: l.asc }))
export const PRIMARY_SCREENSHOTS = 'en'

/**
 * The screenshot language for an App Store locale: the kit's own (es-MX → es), else one in the same language
 * (es-ES → es), else English.
 */
export function screenshotLocale(ascLocale) {
  const lower = ascLocale.toLowerCase()
  const exact = SCREENSHOT_LOCALES.find((l) => l.asc.toLowerCase() === lower)
  if (exact) return exact.code
  const lang = lower.split('-')[0]
  const same = SCREENSHOT_LOCALES.find((l) => l.asc.toLowerCase().split('-')[0] === lang)
  return same?.code ?? PRIMARY_SCREENSHOTS
}

/** Every App Store locale in the kit with the screenshots it shows, in the kit's order. */
export function localePlan(kit, only) {
  const wanted = only?.length ? new Set(only.map((l) => l.toLowerCase())) : null
  const locales = Object.keys(kit.ios.localizations).filter(
    (l) => !wanted || wanted.has(l.toLowerCase()),
  )
  if (wanted && !locales.length)
    throw Error(
      `None of ${only.join(', ')} is in the kit. It has ${Object.keys(kit.ios.localizations).join(', ')}.`,
    )
  return locales.map((locale) => {
    const code = screenshotLocale(locale)
    return { locale, screenshots: code, screenshotsAsc: LOCALES[code].asc }
  })
}

/** The screenshot languages to render for a set of locales: always English, for the fallback. */
export const renderLocales = (plan) => [
  ...new Set([PRIMARY_SCREENSHOTS, ...plan.map((p) => p.screenshots)]),
]

/**
 * Metadata as files: App Store in fastlane deliver's names under ios/<locale>/, Google Play in fastlane
 * supply's under android/<locale>/. Paths are relative to the metadata folder.
 */
export function metadataFiles(kit) {
  const files = []
  const add = (path, text) => files.push({ path, text: text == null ? '' : String(text) })
  for (const [locale, l] of Object.entries(kit.ios.localizations)) {
    const dir = `ios/${locale}`
    add(`${dir}/name.txt`, l.name)
    add(`${dir}/subtitle.txt`, l.subtitle)
    add(`${dir}/promotional_text.txt`, l.promotional_text)
    add(`${dir}/description.txt`, l.description)
    add(`${dir}/keywords.txt`, l.keywords)
    add(`${dir}/release_notes.txt`, l.whats_new)
    add(`${dir}/privacy_url.txt`, kit.links.privacy_policy)
    if (kit.links.website) {
      add(`${dir}/support_url.txt`, kit.links.website)
      add(`${dir}/marketing_url.txt`, kit.links.website)
    }
  }
  add('ios/primary_category.txt', kit.ios.primary_category)
  add('ios/secondary_category.txt', kit.ios.secondary_category)
  for (const [locale, l] of Object.entries(kit.android.listings)) {
    const dir = `android/${locale}`
    add(`${dir}/title.txt`, l.title)
    add(`${dir}/short_description.txt`, l.short_description)
    add(`${dir}/full_description.txt`, l.full_description)
  }
  return files
}
