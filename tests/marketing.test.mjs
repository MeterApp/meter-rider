// The marketing kit: its color rules match the app's, every translation is complete, and every slide
// composes for every sample fleet and language without touching Chrome.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'
import * as app from '../src/theme.ts'
import * as kit from '../marketing/src/color.mjs'
import { composeSlide, context, SLIDES } from '../marketing/src/compose.mjs'
import { DEVICES, LOCALES } from '../marketing/src/locales.mjs'
import { loadCss, loadFleet, loadStrings } from '../marketing/render.mjs'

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
