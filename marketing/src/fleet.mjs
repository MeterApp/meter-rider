// Turns a fleet file into what the slides draw: its ride options as Meter lists them (name, service_class,
// capacity) and its own cars (year, make, model, color), matched to each other.

// Meter's ride option classes (rider fleet profile, ride_catalog[].service_class) and the shape drawn for each.
// An unknown class reads as custom.
const BODY_FOR_CLASS = {
  standard: 'sedan',
  pet_friendly: 'sedan',
  custom: 'sedan',
  xl: 'suv',
  premium_suv: 'suv',
  premium: 'executive',
  van: 'van',
  accessible: 'van',
}
export const RIDE_CLASSES = Object.keys(BODY_FOR_CLASS)
export const bodyForClass = (cls) => BODY_FOR_CLASS[cls] ?? 'sedan'
// These classes say nothing about the car, so their shape is only a guess: a shuttle company's "Group
// Shuttle" is a custom option.
const ANY_BODY = ['standard', 'pet_friendly', 'custom']
// The shape to draw when the fleet has no car to show: more riders than an SUV seats needs a van. Never used
// to match a car to an option, which would caption a seven-seat van with a 14-seat option.
const drawnBody = (cls, seats) => (ANY_BODY.includes(cls) && seats > 7 ? 'van' : bodyForClass(cls))

// Models that aren't sedans, by the shape drawn for them, matched on whole words of the model name only (so
// "ES" can't match "Mercedes"). Anything else is drawn as a sedan; a vehicle's own `body` overrides this.
const words = (list) => new RegExp(`\\b(${list.join('|')})\\b`, 'i')
const MODELS = {
  van: words([
    'sienna',
    'odyssey',
    'pacifica',
    'carnival',
    'sedona',
    'transit( connect)?',
    'sprinter',
    'metris',
    'promaster',
    'express',
    'savana',
    'town & country',
    'grand caravan',
    'nv200',
    'e-?series',
    'v-?class',
    'voyager',
  ]),
  suv: words([
    'suburban',
    'tahoe',
    'yukon( xl)?',
    'escalade',
    'navigator',
    'expedition',
    'explorer',
    'highlander',
    'pilot',
    'rav4',
    'cr-?v',
    'rogue',
    'pathfinder',
    'armada',
    'sequoia',
    '4runner',
    'grand cherokee',
    'durango',
    'traverse',
    'telluride',
    'palisade',
    'santa fe',
    'sorento',
    'x[357]',
    'gl[abces]',
    'gls',
    'q[578]',
    'xc[69]0',
    'rx',
    'gx',
    'lx',
    'qx[568]0',
    'model [xy]',
    'range rover',
    'defender',
    'atlas',
    'ascent',
    'cx-?(9|90)',
    'ev9',
  ]),
  executive: words([
    's-?class',
    'e-?class',
    '[57] series',
    'continental',
    'ct[56]',
    'a[68]',
    'ls',
    'es',
    'g[789]0',
    'model s',
    'ghibli',
    'quattroporte',
    'xj',
    'panamera',
    'eqs',
    'eqe',
    'i[57]',
    '300c?',
  ]),
}
export const bodyForModel = (model) =>
  Object.entries(MODELS).find(([, re]) => re.test(model ?? ''))?.[0] ?? 'sedan'

// Meter's car image palette, as paint for the drawn cars. A color typed in other words ("Gris plata",
// "dark blue") takes the first word that names one.
const PAINT = {
  white: '#f2f2f0',
  black: '#0e0f12',
  gray: '#6b6e73',
  silver: '#b8bec6',
  blue: '#1f4e99',
  red: '#b3202a',
  green: '#2e6b3f',
  brown: '#5a3a22',
  beige: '#d9c8a5',
  tan: '#c2a27a',
  orange: '#e2711d',
  yellow: '#f2c230',
  gold: '#c9a23f',
  burgundy: '#6d1a2a',
  purple: '#5b3a8c',
}
const ALIAS = {
  grey: 'gray',
  negro: 'black',
  blanco: 'white',
  gris: 'gray',
  plata: 'silver',
  azul: 'blue',
  rojo: 'red',
}
export function paintFor(color) {
  const words = String(color ?? '')
    .trim()
    .toLowerCase()
    .split(/[\s/,-]+/)
  for (const w of [words.join(' '), ...words]) {
    const name = PAINT[w] ? w : ALIAS[w]
    if (name) return PAINT[name]
  }
  return PAINT.silver
}

/**
 * Up to `n` of the fleet's cars, one per make and model, mixing shapes first so a fleet of forty Camrys and
 * two Suburbans shows both.
 */
export function pickVehicles(vehicles, n) {
  const seen = new Set()
  const unique = vehicles.filter((v) => {
    const key = `${v.make}|${v.model}`.toLowerCase()
    return !seen.has(key) && seen.add(key)
  })
  const byBody = Object.groupBy(unique, (v) => v.body)
  const out = []
  while (out.length < Math.min(n, unique.length))
    for (const list of Object.values(byBody))
      if (list.length && out.length < n) out.push(list.shift())
  return out
}

/** The fleet as the slides use it: ride options and cars, each car matched to an option it can serve. */
export function normalizeFleet(fleet) {
  const rides = (fleet.rides ?? []).map((r) => ({
    name: r.name,
    seats: r.capacity ?? r.seats ?? 4,
    class: RIDE_CLASSES.includes(r.service_class) ? r.service_class : 'custom',
  }))
  if (!rides.length) throw Error('List at least one ride option.')
  for (const r of rides) r.body = bodyForClass(r.class)

  let vehicles = (fleet.vehicles ?? [])
    .filter((v) => v?.make && v?.model)
    .map((v) => ({
      ...v,
      body: v.body ?? bodyForModel(v.model),
      paint: paintFor(v.color),
      label: `${v.make} ${v.model}`,
    }))
  // Without cars on file, draw one per ride option in a neutral paint, named for the option.
  if (!vehicles.length)
    vehicles = rides.map((r) => ({
      body: drawnBody(r.class, r.seats),
      ride: r.name,
      paint: PAINT.silver,
      label: r.name,
      generic: true,
    }))
  // A car serves the ride option it names (`ride`), else the options of its shape take turns: a fleet's
  // Sienna and Transit Connect go to Minivan and Wheelchair accessible, not both to Minivan. Copies of the
  // same make and model go where the first did.
  const turn = {}
  const placed = {}
  for (const v of vehicles) {
    const named = v.ride && rides.find((r) => r.name.toLowerCase() === String(v.ride).toLowerCase())
    const key = `${v.make}|${v.model}`.toLowerCase()
    const same = rides.filter((r) => r.body === v.body)
    if (named) v.ride = named
    else if (!v.generic && placed[key]) v.ride = placed[key]
    else v.ride = same.length ? same[(turn[v.body] = (turn[v.body] ?? -1) + 1) % same.length] : null
    if (!v.generic) placed[key] ??= v.ride
  }
  // Each ride option's picture is the fleet car that serves it, a car of its shape, or a drawing of that shape.
  // A class that names no shape takes any of the fleet's cars first: a van-only fleet never shows a sedan.
  for (const r of rides) {
    const body = drawnBody(r.class, r.seats)
    const anyShape = ANY_BODY.includes(r.class)
    const needsVan = anyShape && body === 'van'
    r.car = vehicles.find((v) => v.ride === r && (!needsVan || v.body === 'van')) ??
      vehicles.find((v) => v.body === body) ??
      (anyShape && !needsVan ? vehicles.find((v) => !v.generic) : undefined) ?? {
        body,
        paint: PAINT.silver,
        label: r.name,
      }
  }
  return { ...fleet, rides, vehicles }
}

// Plain-text editing for the studio: one ride option or car per line.
const lines = (text) =>
  String(text)
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
const cells = (line) => line.split(',').map((c) => c.trim())

/** "Sedan, standard, 4" per line. */
export const formatRides = (rides) =>
  rides.map((r) => `${r.name}, ${r.service_class ?? 'custom'}, ${r.capacity}`).join('\n')
export function parseRides(text) {
  const rides = lines(text).map((line) => {
    const [name, cls = 'custom', capacity = '4'] = cells(line)
    if (!RIDE_CLASSES.includes(cls.toLowerCase()))
      throw Error(`"${line}": the type is one of ${RIDE_CLASSES.join(', ')}.`)
    if (!/^\d+$/.test(capacity)) throw Error(`"${line}": end with the number of seats.`)
    return { name, service_class: cls.toLowerCase(), capacity: Number(capacity) }
  })
  if (!rides.length) throw Error('List at least one ride option.')
  return rides
}

const TWO_WORD_MAKES = ['alfa romeo', 'aston martin', 'land rover', 'rolls royce', 'mercedes benz']
/** "2022 Toyota Camry Hybrid, White, 7XKC 221, https://photo" per line; the plate and photo are optional. */
export const formatVehicles = (vehicles) =>
  vehicles
    .map((v) =>
      [`${v.year} ${v.make} ${v.model}`, v.color ?? '', v.plate ?? '', v.image ?? '']
        .join(', ')
        .replace(/(, )+$/, ''),
    )
    .join('\n')
export function parseVehicles(text, previous = []) {
  return lines(text).map((line) => {
    const [name, color = '', plate = '', image = ''] = cells(line)
    const m = name.match(/^(\d{4})\s+(.+)$/)
    if (!m) throw Error(`"${line}": start with the year, then make and model.`)
    const rest = m[2]
    const two = TWO_WORD_MAKES.find((mk) =>
      rest
        .toLowerCase()
        .replace('-', ' ')
        .startsWith(mk + ' '),
    )
    const cut = two ? two.length : rest.indexOf(' ')
    if (cut < 1) throw Error(`"${line}": give the make and the model.`)
    if (image && !/^https:\/\//.test(image)) throw Error(`"${line}": a photo must be an https URL.`)
    const v = {
      year: m[1],
      make: rest.slice(0, cut),
      model: rest.slice(cut).trim(),
      color: color || null,
    }
    // Keep what the file had for the same car (its drawn shape, say) that the line can't say.
    const same = previous.find((p) => p.year === v.year && p.make === v.make && p.model === v.model)
    return { ...same, ...v, plate: plate || null, image: image || null }
  })
}
