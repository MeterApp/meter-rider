// The marketing kit: its color rules match the app's, every translation is complete, and every slide
// composes for every sample fleet and language without touching Chrome.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'
import * as app from '../src/theme.ts'
import * as kit from '../marketing/src/color.mjs'
import {
  checkStrings,
  composeSlide,
  context,
  DRIVER_NAMES,
  SLIDES,
  withDrivers,
} from '../marketing/src/compose.mjs'
import { DEVICES, LOCALES } from '../marketing/src/locales.mjs'
import { loadCss, loadFleet, loadStrings } from '../marketing/render.mjs'
import {
  formatVehicles,
  normalizeFleet,
  paintFor,
  parseRides,
  parseVehicles,
  pickVehicles,
} from '../marketing/src/fleet.mjs'

test('fleet colors follow the app rules', () => {
  for (const brand of [
    '#F5B700',
    '#8C1D2B',
    '#00A896',
    '#000000',
    '#FFFFFF',
    '#1E3A8A',
    null,
    'teal',
  ]) {
    assert.equal(kit.accent(brand), app.accent(brand), `accent ${brand}`)
    assert.equal(kit.brandFill(brand), app.brandFill(brand), `fill ${brand}`)
    const fill = app.brandFill(brand)
    assert.equal(kit.onAccent(fill), app.onAccent(fill), `label on ${brand}`)
  }
})

test('every language has a complete translation', () => {
  for (const code of Object.keys(LOCALES)) assert.doesNotThrow(() => loadStrings(code), code)
})

test('every slide composes for every sample fleet and language', () => {
  const css = loadCss()
  const fleets = readdirSync('marketing/fleets').filter((f) => f.endsWith('.json'))
  assert.ok(fleets.length > 0)
  for (const file of fleets) {
    const { fleet, asset } = loadFleet(`marketing/fleets/${file}`)
    for (const code of Object.keys(LOCALES)) {
      const ctx = context({ fleet, strings: loadStrings(code), code, asset })
      for (const slide of SLIDES) {
        const html = composeSlide({ slide, ctx, device: DEVICES['iphone-6.9'], css })
        assert.match(html, /^<!doctype html>/)
        assert.doesNotMatch(html, /\{\{|undefined|NaN/, `${file} ${code} ${slide.id}`)
      }
    }
  }
})

test('fleet text cannot inject markup', () => {
  const { fleet, asset } = loadFleet('marketing/fleets/harbor-cars.json')
  const evil = { ...fleet, name: '<img src=x onerror=alert(1)>', city: '"><script>x</script>' }
  const ctx = context({ fleet: evil, strings: loadStrings('en'), code: 'en', asset })
  const html = SLIDES.map((slide) => slide.html(ctx)).join('')
  assert.doesNotMatch(html, /<img src=x|<script>x/)
})

test('one driver is enough: a second is filled in, the same every time', () => {
  const { fleet } = loadFleet('marketing/fleets/harbor-cars.json')
  const solo = { ...fleet, drivers: [{ name: 'Marcus' }] }
  const [first, second] = withDrivers(solo)
  assert.equal(first.name, 'Marcus')
  assert.ok(DRIVER_NAMES.includes(second.name))
  assert.notEqual(second.name, 'Marcus')
  assert.equal(withDrivers(solo)[1].name, second.name)
  const two = { ...fleet, drivers: [{ name: 'Marcus' }, { name: 'Zoe' }] }
  assert.deepEqual(
    withDrivers(two).map((d) => d.name),
    ['Marcus', 'Zoe'],
  )
  assert.throws(() => withDrivers({ ...fleet, drivers: [{ name: ' ' }] }))
})

test('slides show no prices, phone numbers, ratings or years', () => {
  const css = loadCss()
  for (const file of readdirSync('marketing/fleets').filter((f) => f.endsWith('.json'))) {
    const { fleet, asset } = loadFleet(`marketing/fleets/${file}`)
    const ctx = context({ fleet, strings: loadStrings('en'), code: 'en', asset })
    const html = SLIDES.map((slide) =>
      composeSlide({ slide, ctx, device: DEVICES['iphone-6.9'], css }),
    ).join('')
    const text = html.replace(/<style>[\s\S]*?<\/style>|<script>[\s\S]*?<\/script>|<[^>]+>/g, ' ')
    assert.doesNotMatch(text, /[$€£]\s?\d|\d\s?[$€£]/, `${file}: price`)
    assert.doesNotMatch(text, /\(\d{3}\) \d{3}-\d{4}/, `${file}: phone number`)
    assert.doesNotMatch(text, /\b\d\.\d{1,2}\b|since \d{4}|rating/i, `${file}: rating or years`)
  }
})

test('ride options come from the fleet and cars are matched to them', () => {
  const fleet = normalizeFleet({
    rides: [
      { name: 'Sedan', service_class: 'standard', capacity: 4 },
      { name: 'Big one', service_class: 'premium_suv', capacity: 6 },
      { name: 'Mystery', service_class: 'hover', capacity: 2 },
    ],
    vehicles: [
      { year: '2022', make: 'Toyota', model: 'Camry', color: 'Gris plata' },
      { year: '2021', make: 'Toyota', model: 'Camry', color: 'White' },
      { year: '2024', make: 'Cadillac', model: 'Escalade', color: 'Black' },
    ],
  })
  assert.deepEqual(
    fleet.rides.map((r) => [r.name, r.body, r.seats]),
    [
      ['Sedan', 'sedan', 4],
      ['Big one', 'suv', 6],
      ['Mystery', 'sedan', 2],
    ],
  )
  assert.equal(fleet.vehicles[0].paint, paintFor('gray'))
  assert.equal(fleet.vehicles[2].ride.name, 'Big one')
  assert.equal(fleet.rides[1].car.label, 'Cadillac Escalade')
  // One card per make and model, shapes mixed first.
  assert.deepEqual(
    pickVehicles(fleet.vehicles, 4).map((v) => v.label),
    ['Toyota Camry', 'Cadillac Escalade'],
  )
  // Cars of one shape take turns across the options of that shape, unless a car names its option.
  const vans = normalizeFleet({
    rides: [
      { name: 'Minivan', service_class: 'van', capacity: 6 },
      { name: 'Wheelchair accessible', service_class: 'accessible', capacity: 4 },
    ],
    vehicles: [
      { make: 'Toyota', model: 'Sienna' },
      { make: 'Toyota', model: 'Sienna' },
      { make: 'Ford', model: 'Transit Connect' },
      { make: 'Honda', model: 'Odyssey', ride: 'wheelchair accessible' },
    ],
  })
  assert.deepEqual(
    vans.vehicles.map((v) => v.ride.name),
    ['Minivan', 'Minivan', 'Wheelchair accessible', 'Wheelchair accessible'],
  )
  assert.equal(vans.rides[1].car.label, 'Ford Transit Connect')
  // With no cars on file, each ride option is drawn by its shape.
  const bare = normalizeFleet({ rides: [{ name: 'XL', service_class: 'xl', capacity: 6 }] })
  assert.deepEqual(
    bare.vehicles.map((v) => [v.label, v.body]),
    [['XL', 'suv']],
  )
  // A van-only shuttle fleet with standard and custom options never shows a sedan.
  const options = [
    { name: 'Private Ride', service_class: 'standard', capacity: 1 },
    { name: 'Group Shuttle', service_class: 'custom', capacity: 14 },
  ]
  const shuttle = normalizeFleet({
    rides: options,
    vehicles: [{ year: '2020', make: 'Ford', model: 'Transit', color: 'Black' }],
  })
  assert.deepEqual(
    shuttle.rides.map((r) => r.car.label),
    ['Ford Transit', 'Ford Transit'],
  )
  // The van is not captioned with an option it may not seat.
  assert.equal(shuttle.vehicles[0].ride, null)
  assert.deepEqual(
    normalizeFleet({ rides: options }).vehicles.map((v) => v.body),
    ['sedan', 'van'],
  )
  // A mixed fleet shows its van for the big option, and a sedan-only fleet gets a drawn van.
  const camry = { make: 'Toyota', model: 'Camry' }
  const mixed = [camry, { make: 'Ford', model: 'Transit' }]
  assert.deepEqual(
    [mixed, [camry]].map((vehicles) =>
      normalizeFleet({ rides: options, vehicles }).rides.map((r) => `${r.car.label} ${r.car.body}`),
    ),
    [
      ['Toyota Camry sedan', 'Ford Transit van'],
      ['Toyota Camry sedan', 'Group Shuttle van'],
    ],
  )
  // A car that names its option is that option's picture, whatever its shape.
  const named = normalizeFleet({
    rides: options,
    vehicles: [mixed[1], { make: 'Chevrolet', model: 'Suburban', ride: 'Private Ride' }],
  })
  assert.equal(named.rides[0].car.label, 'Chevrolet Suburban')
  // A class that does name a shape keeps it.
  const suv = normalizeFleet({
    rides: [{ name: 'XL', service_class: 'xl', capacity: 6 }],
    vehicles: [{ make: 'Ford', model: 'Transit' }],
  })
  assert.equal(suv.rides[0].car.body, 'suv')
})

test('the studio reads ride options and cars as lines', () => {
  assert.deepEqual(parseRides('Sedan, standard, 4\n\nVan, van, 7'), [
    { name: 'Sedan', service_class: 'standard', capacity: 4 },
    { name: 'Van', service_class: 'van', capacity: 7 },
  ])
  assert.throws(() => parseRides('Sedan, fancy, 4'), /type is one of/)
  const cars = parseVehicles(
    '2022 Toyota Camry Hybrid, White, 7XKC 221\n2023 Land Rover Defender, Green',
  )
  assert.deepEqual(
    cars.map((v) => [v.year, v.make, v.model, v.color, v.plate]),
    [
      ['2022', 'Toyota', 'Camry Hybrid', 'White', '7XKC 221'],
      ['2023', 'Land Rover', 'Defender', 'Green', null],
    ],
  )
  assert.equal(
    formatVehicles(cars),
    '2022 Toyota Camry Hybrid, White, 7XKC 221\n2023 Land Rover Defender, Green',
  )
  assert.throws(() => parseVehicles('Toyota Camry'), /year/)
  assert.throws(() => parseVehicles('2022 Toyota Camry, White, , http://x'), /https/)
})

test('counts take the language plural form', () => {
  const { fleet, asset } = loadFleet('marketing/fleets/harbor-cars.json')
  const seats = (code, n) =>
    context({ fleet, strings: loadStrings(code), code, asset }).t(
      'app.seats',
      { count: String(n) },
      n,
    )
  assert.equal(seats('en', 1), '1 seat')
  assert.equal(seats('en', 6), '6 seats')
  assert.equal(seats('ar', 2), 'مقعدان')
  assert.equal(seats('ar', 4), '4 مقاعد')
  assert.equal(seats('ar', 12), '12 مقعدًا')
  assert.equal(seats('de', 1), '1 Sitzplatz')
  assert.equal(seats('ja', 4), '4人乗り')
  const en = { app: { seats: '{{count}} seats' } }
  assert.throws(
    () => checkStrings(en, { app: { seats: 'x', seats_few: '{{n}} y' } }, 'xx'),
    /placeholders differ in app.seats_few/,
  )
  assert.throws(() => checkStrings(en, { app: { seats: 'x', nope_one: 'y' } }, 'xx'), /nope_one/)
  assert.doesNotThrow(() =>
    checkStrings(en, { app: { seats: '{{count}} x', seats_one: 'one x' } }, 'xx'),
  )
})
