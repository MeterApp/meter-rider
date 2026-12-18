// The package Meter's console imports: the kit's slides as HTML, with no files read, matching what render.mjs
// screenshots.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { ASSETS, assetsSource } from '../marketing/scripts/assets.mjs'
import { composeSlide, context, SLIDES } from '../marketing/src/compose.mjs'
import { DEVICES } from '../marketing/src/locales.mjs'
import { previewSlides } from '../marketing/src/preview.mjs'
import { fleetFromKit } from '../marketing/src/store-kit.mjs'
import { loadCss, loadStrings } from '../marketing/render.mjs'

const kit = () => JSON.parse(readFileSync('tests/fixtures/store-kit.json', 'utf8')).kit
// Car drawings number their clip paths from a counter, so the ids differ between two renders of one page.
const sameIds = (slides) => slides.map((s) => ({ ...s, html: s.html.replace(/\bcar\d+/g, 'car') }))
const pkg = JSON.parse(readFileSync('marketing/package.json', 'utf8'))

test('src/assets.mjs is current: run node marketing/scripts/assets.mjs', () => {
  assert.equal(readFileSync(ASSETS, 'utf8'), assetsSource())
})

test('the preview is the page render.mjs screenshots', () => {
  const preview = previewSlides({ kit: kit(), locale: 'de-DE' })
  assert.equal(preview.locale, 'de')
  assert.deepEqual([preview.width, preview.height], [1320, 2868])
  const ctx = context({ fleet: fleetFromKit(kit()).fleet, strings: loadStrings('de'), code: 'de' })
  assert.deepEqual(
    sameIds(preview.slides),
    sameIds(
      SLIDES.map((slide) => ({
        id: slide.id,
        html: composeSlide({ slide, ctx, device: DEVICES['iphone-6.9'], css: loadCss() }),
      })),
    ),
  )
})

test('an App Store locale without its own slides shows its language or English', () => {
  assert.equal(previewSlides({ kit: kit(), locale: 'es-ES' }).locale, 'es')
  assert.equal(previewSlides({ kit: kit(), locale: 'fr-FR' }).locale, 'en')
  assert.equal(previewSlides({ kit: kit(), locale: 'ar-SA', device: 'ipad-13' }).width, 2064)
})

test('a fleet the slides cannot draw names the kit issue', () => {
  assert.throws(() => previewSlides({ kit: { fleet: { ...kit().fleet, rides: [] } } }), /no_rides/)
  assert.throws(() => previewSlides({ kit: { fleet: { ...kit().fleet, city: null } } }), /no_city/)
})

test('a fleet with no published drivers still previews, with a warning', () => {
  const preview = previewSlides({ kit: { fleet: { ...kit().fleet, drivers: [] } } })
  assert.equal(preview.slides.length, SLIDES.length)
  assert.ok(preview.warnings.some((w) => /no_drivers/.test(w)))
})

test('the package ships every module the preview imports, and nothing that needs Node', () => {
  const shipped = new Set(pkg.files)
  const seen = new Set()
  const walk = (file) => {
    if (seen.has(file)) return
    seen.add(file)
    assert.ok(shipped.has(file), `${file} is imported but not in package.json files`)
    const source = readFileSync(`marketing/${file}`, 'utf8')
    assert.doesNotMatch(source, /from 'node:/, `${file} imports a Node module`)
    for (const [, rel] of source.matchAll(/from '\.\/([\w-]+\.mjs)'/g)) walk(`src/${rel}`)
  }
  walk(pkg.exports['.'].default.replace('./', ''))
  assert.ok(shipped.has(pkg.exports['.'].types.replace('./', '')))
})
