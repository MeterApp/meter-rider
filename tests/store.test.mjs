// The store command: Meter's store kit becomes a fleet file, metadata files and an App Store Connect plan, and a
// dry run sends nothing.
import test from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPairSync, verify } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { applyPlan, describePlan, planAsc, readState, signToken } from '../marketing/src/asc.mjs'
import { composeSlide, context, DRIVER_NAMES, SLIDES } from '../marketing/src/compose.mjs'
import { DEVICES } from '../marketing/src/locales.mjs'
import {
  fleetFromKit,
  localePlan,
  metadataFiles,
  renderLocales,
  screenshotLocale,
} from '../marketing/src/store-kit.mjs'
import { loadCss, loadFleet, loadStrings } from '../marketing/render.mjs'
import { run } from '../marketing/store.mjs'

const FIXTURE = 'tests/fixtures/store-kit.json'
const kitFixture = () => JSON.parse(readFileSync(FIXTURE, 'utf8')).kit
const shotFiles = (code, n = 7) =>
  Array.from({ length: n }, (_, i) => ({
    file: `/x/${code}/0${i + 1}-slide.png`,
    checksum: `${code}${i}`,
  }))
const SHOTS = Object.fromEntries(
  ['en', 'es', 'de', 'ar', 'ja'].map((c) => [c, { 'iphone-6.9': shotFiles(c) }]),
)

test('App Store locales map to the screenshot languages, else English', () => {
  const cases = {
    'en-US': 'en',
    'en-GB': 'en',
    'es-MX': 'es',
    'es-ES': 'es',
    'de-DE': 'de',
    'ar-SA': 'ar',
    ja: 'ja',
    'fr-FR': 'en',
    'zh-Hans': 'en',
    no: 'en',
  }
  for (const [asc, code] of Object.entries(cases)) assert.equal(screenshotLocale(asc), code, asc)

  const plan = localePlan(kitFixture())
  assert.deepEqual(
    plan.map((p) => `${p.locale}:${p.screenshotsAsc}`),
    [
      'en-US:en-US',
      'es-ES:es-MX',
      'es-MX:es-MX',
      'de-DE:de-DE',
      'fr-FR:en-US',
      'ja:ja',
      'ar-SA:ar-SA',
    ],
  )
  assert.deepEqual(renderLocales(plan), ['en', 'es', 'de', 'ja', 'ar'])
  assert.deepEqual(renderLocales(localePlan(kitFixture(), ['fr-FR'])), ['en'])
  assert.throws(() => localePlan(kitFixture(), ['it']), /None of it is in the kit/)
})

test('the kit becomes a fleet file every slide renders from', () => {
  const kit = kitFixture()
  const { fleet, warnings } = fleetFromKit(kit)
  assert.deepEqual(fleet.story, {
    pickup: 'Quantico Station',
    dropoff: 'Stafford',
    home: 'Quantico Station',
    work: 'Triangle',
    past: ['Quantico Station', 'Stafford', 'Triangle'],
  })
  assert.match(warnings.join('\n'), /pickup, dropoff, home, work/)

  const dir = mkdtempSync(join(tmpdir(), 'store-test-'))
  try {
    const file = join(dir, 'fleet.json')
    writeFileSync(file, JSON.stringify(fleet))
    const loaded = loadFleet(file)
    const css = loadCss()
    for (const code of ['en', 'ja']) {
      const ctx = context({
        fleet: loaded.fleet,
        strings: loadStrings(code),
        code,
        asset: loaded.asset,
      })
      for (const slide of SLIDES)
        assert.doesNotMatch(
          composeSlide({ slide, ctx, device: DEVICES['iphone-6.9'], css }),
          /\{\{|undefined|NaN/,
          `${code} ${slide.id}`,
        )
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('a kit with no drivers, cars or areas still renders, and says what it filled', () => {
  const kit = kitFixture()
  Object.assign(kit.fleet, { drivers: [], vehicles: [], story: { past: [] } })
  const first = fleetFromKit(kit)
  assert.equal(first.fleet.drivers.length, 1)
  assert.ok(DRIVER_NAMES.includes(first.fleet.drivers[0].name))
  assert.deepEqual(fleetFromKit(kit).fleet.drivers, first.fleet.drivers, 'same name every run')
  assert.equal(first.fleet.story.pickup, 'Quantico')
  const notes = first.warnings.join('\n')
  assert.match(notes, /no_drivers/)
  assert.match(notes, /no_vehicles/)
  assert.match(notes, /starts and ends at the same place/)

  const withStory = fleetFromKit(kit, { story: { pickup: '1 Main St', dropoff: 'DCA Terminal 2' } })
  assert.equal(withStory.fleet.story.pickup, '1 Main St')
  assert.equal(withStory.fleet.story.dropoff, 'DCA Terminal 2')
  assert.equal(withStory.fleet.story.home, '1 Main St')

  const stale = kitFixture()
  stale.fleet.drivers = [{ name: 'Ana', vehicle: 4, photo: null }]
  assert.equal(fleetFromKit(stale).fleet.drivers[0].vehicle, null)

  const noCity = kitFixture()
  noCity.fleet.city = null
  assert.throws(() => fleetFromKit(noCity), /no_city/)
  assert.equal(fleetFromKit(noCity, { city: 'Stafford' }).fleet.city, 'Stafford')
})

test('metadata files follow fastlane deliver and supply', () => {
  const kit = kitFixture()
  const files = Object.fromEntries(metadataFiles(kit).map((f) => [f.path, f.text]))
  assert.equal(files['ios/en-US/name.txt'], 'Qtown Cabs')
  assert.equal(files['ios/es-MX/subtitle.txt'], 'es-MX rides in Quantico')
  assert.equal(files['ios/ja/release_notes.txt'], 'ja whats new')
  assert.equal(files['ios/de-DE/keywords.txt'], 'taxi,cab,airport')
  assert.equal(files['ios/en-US/privacy_url.txt'], 'https://www.meterapp.co/privacy')
  assert.equal(files['ios/en-US/support_url.txt'], 'https://qtowncabs.example')
  assert.equal(files['ios/primary_category.txt'], 'TRAVEL')
  assert.equal(files['android/iw-IL/short_description.txt'], 'he short')
  assert.equal(files['android/es-419/full_description.txt'], 'es full')
  kit.links.website = null
  assert.ok(!metadataFiles(kit).some((f) => f.path.endsWith('support_url.txt')))
})

test('a plan without App Store Connect sets everything and shares the English screenshots', () => {
  const kit = kitFixture()
  const ops = planAsc({ kit, locales: localePlan(kit), shots: SHOTS, devices: ['iphone-6.9'] })
  const shots = Object.fromEntries(
    ops.filter((o) => o.type === 'screenshots').map((o) => [o.locale, `${o.action} ${o.from}`]),
  )
  assert.deepEqual(shots, {
    'en-US': 'upload en-US',
    'es-ES': 'upload es-MX',
    'es-MX': 'upload es-MX',
    'de-DE': 'upload de-DE',
    'fr-FR': 'inherit en-US',
    ja: 'upload ja',
    'ar-SA': 'upload ar-SA',
  })
  const version = ops.find((o) => o.type === 'version' && o.locale === 'de-DE')
  assert.deepEqual(Object.keys(version.fields), [
    'description',
    'keywords',
    'promotionalText',
    'whatsNew',
    'supportUrl',
    'marketingUrl',
  ])
  const lines = describePlan(ops, { state: null, appId: '6848428967' })
  assert.match(lines[0], /app 6848428967: not read \(no API key/)
  assert.ok(lines.includes('          categories      set TRAVEL / NAVIGATION'))
  assert.ok(lines.includes('  fr-FR   iphone-6.9      shows en-US screenshots'))
  assert.ok(
    lines.includes(
      '  es-ES   iphone-6.9      upload with 7 es-MX screenshots (01 02 03 04 05 06 07)',
    ),
  )
})

const STATE = () => ({
  appId: '6848428967',
  name: 'Qtown Cabs',
  primaryLocale: 'en-US',
  appInfo: {
    id: 'info1',
    primaryCategory: 'TRAVEL',
    secondaryCategory: null,
    localizations: {
      'en-US': {
        id: 'il-en',
        name: 'Qtown Cabs',
        subtitle: 'old subtitle',
        privacyPolicyUrl: 'https://www.meterapp.co/privacy',
      },
    },
  },
  version: {
    id: 'v1',
    versionString: '1.0',
    state: 'PREPARE_FOR_SUBMISSION',
    first: true,
    localizations: {
      'en-US': {
        id: 'vl-en',
        description: 'en description',
        keywords: 'taxi,cab,airport',
        promotionalText: 'en promo',
        supportUrl: 'https://qtowncabs.example',
        marketingUrl: 'https://qtowncabs.example',
        sets: {
          APP_IPHONE_67: { id: 'set-en', checksums: shotFiles('en').map((f) => f.checksum) },
        },
      },
      'fr-FR': { id: 'vl-fr', sets: { APP_IPHONE_67: { id: 'set-fr', checksums: ['old'] } } },
      'de-DE': { id: 'vl-de', sets: { APP_IPHONE_67: { id: 'set-de', checksums: ['old'] } } },
    },
  },
})

test('a plan against App Store Connect changes only what differs', () => {
  const kit = kitFixture()
  const ops = planAsc({
    kit,
    locales: localePlan(kit),
    shots: SHOTS,
    devices: ['iphone-6.9'],
    state: STATE(),
  })
  const find = (type, locale) => ops.find((o) => o.type === type && o.locale === locale)
  assert.deepEqual(ops[0], {
    type: 'categories',
    action: 'update',
    fields: { secondaryCategory: 'NAVIGATION' },
  })
  assert.deepEqual(find('info', 'en-US'), {
    type: 'info',
    locale: 'en-US',
    action: 'update',
    fields: { subtitle: 'en rides in Quantico' },
    id: 'il-en',
  })
  assert.equal(find('info', 'ja').action, 'create')
  assert.equal(find('version', 'en-US').action, 'same', "What's New is left out on a first version")
  assert.ok(!('whatsNew' in find('version', 'de-DE').fields))
  assert.equal(find('version', 'ja').action, 'create')
  assert.equal(find('screenshots', 'en-US').action, 'same')
  assert.equal(find('screenshots', 'de-DE').action, 'replace')
  assert.equal(find('screenshots', 'ja').action, 'upload')
  assert.deepEqual(
    { action: find('screenshots', 'fr-FR').action, setId: find('screenshots', 'fr-FR').setId },
    { action: 'clear', setId: 'set-fr' },
  )
  const lines = describePlan(ops, { state: STATE(), appId: '6848428967' })
  assert.match(
    lines[0],
    /Qtown Cabs \(app 6848428967\), version 1.0 \(PREPARE_FOR_SUBMISSION\), primary locale en-US/,
  )
  assert.ok(lines.includes('  en-US   name, subtitle  update subtitle'))
  assert.ok(
    lines.includes(
      '  ja      listing         create description, keywords, promotionalText, supportUrl, marketingUrl',
    ),
  )
  assert.ok(
    lines.includes('  fr-FR   iphone-6.9      remove its own set to show en-US screenshots'),
  )

  const nonEnglish = { ...STATE(), primaryLocale: 'it' }
  const all = planAsc({
    kit,
    locales: localePlan(kit),
    shots: SHOTS,
    devices: ['iphone-6.9'],
    state: nonEnglish,
  })
  assert.equal(
    all.find((o) => o.type === 'screenshots' && o.locale === 'fr-FR').action,
    'replace',
    'without the primary locale in the kit, every locale gets its own set',
  )

  assert.throws(
    () =>
      planAsc({
        kit,
        locales: localePlan(kit),
        shots: SHOTS,
        devices: ['iphone-6.9'],
        state: { ...STATE(), version: null },
      }),
    /no iOS version open for editing/,
  )
})

/** A stand-in for App Store Connect that answers from a table and records every call. */
function fakeApi(routes) {
  const calls = []
  const api = async (path, { method = 'GET', body } = {}) => {
    calls.push({ method, path, body })
    for (const [pattern, answer] of routes)
      if (pattern.test(`${method} ${path}`))
        return typeof answer === 'function' ? answer(body) : answer
    return { data: [] }
  }
  return { api, calls }
}

test('reading App Store Connect only reads', async () => {
  const { api, calls } = fakeApi([
    [
      /GET \/v1\/apps\/123$/,
      { data: { attributes: { name: 'Qtown Cabs', primaryLocale: 'en-US' } } },
    ],
    [
      /appInfos\?/,
      {
        data: [
          { id: 'old', attributes: { state: 'READY_FOR_DISTRIBUTION' } },
          { id: 'info1', attributes: { state: 'PREPARE_FOR_SUBMISSION' } },
        ],
      },
    ],
    [
      /appInfoLocalizations/,
      { data: [{ id: 'il-en', attributes: { locale: 'en-US', name: 'Qtown Cabs' } }] },
    ],
    [/primaryCategory/, { data: { type: 'appCategories', id: 'TRAVEL' } }],
    [/secondaryCategory/, { data: null }],
    [
      /appStoreVersions\?/,
      {
        data: [
          {
            id: 'v1',
            attributes: { versionString: '1.0', appVersionState: 'PREPARE_FOR_SUBMISSION' },
          },
        ],
      },
    ],
    [
      /appStoreVersionLocalizations\?/,
      { data: [{ id: 'vl-en', attributes: { locale: 'en-US', description: 'd' } }] },
    ],
    [
      /appScreenshotSets\?/,
      {
        data: [
          { id: 's67', attributes: { screenshotDisplayType: 'APP_IPHONE_67' } },
          { id: 'sipad', attributes: { screenshotDisplayType: 'APP_IPAD_PRO_3GEN_129' } },
        ],
      },
    ],
    [
      /s67\/appScreenshots/,
      {
        data: [
          { attributes: { sourceFileChecksum: 'a' } },
          { attributes: { sourceFileChecksum: 'b' } },
        ],
      },
    ],
  ])
  const state = await readState(api, '123', { devices: ['iphone-6.9'] })
  assert.ok(calls.every((c) => c.method === 'GET'))
  assert.equal(state.appInfo.id, 'info1')
  assert.equal(state.appInfo.primaryCategory, 'TRAVEL')
  assert.equal(state.appInfo.secondaryCategory, null)
  assert.equal(state.version.first, true)
  assert.deepEqual(state.version.localizations['en-US'].sets, {
    APP_IPHONE_67: { id: 's67', checksums: ['a', 'b'] },
  })
  assert.ok(!calls.some((c) => c.path.includes('sipad')), 'unmanaged device sets are not read')
})

test('applying a plan writes localizations and replaces screenshot sets in order', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'store-test-'))
  try {
    const files = ['01-hero.png', '02-booking.png'].map((name) => {
      const file = join(dir, name)
      writeFileSync(file, name)
      return { file, checksum: 'x' }
    })
    let shot = 0
    const { api, calls } = fakeApi([
      [/POST \/v1\/appStoreVersionLocalizations/, { data: { id: 'vl-ja' } }],
      [/POST \/v1\/appScreenshotSets/, { data: { id: 'new-set' } }],
      [
        /POST \/v1\/appScreenshots$/,
        () => ({
          data: {
            id: `shot${++shot}`,
            attributes: {
              uploadOperations: [
                {
                  method: 'PUT',
                  url: 'https://upload.example/x',
                  offset: 0,
                  length: 4,
                  requestHeaders: [],
                },
              ],
            },
          },
        }),
      ],
      [
        /GET \/v1\/appScreenshots\//,
        { data: { attributes: { assetDeliveryState: { state: 'COMPLETE' } } } },
      ],
      [/.*/, { data: {} }],
    ])
    const uploads = []
    const fetch = async (url, init) => (uploads.push({ url, size: init.body.length }), { ok: true })
    const ops = [
      { type: 'categories', action: 'update', fields: { secondaryCategory: 'NAVIGATION' } },
      { type: 'info', locale: 'en-US', action: 'update', fields: { subtitle: 's' }, id: 'il-en' },
      { type: 'version', locale: 'ja', action: 'create', fields: { description: 'd' } },
      {
        type: 'screenshots',
        locale: 'ja',
        device: 'iphone-6.9',
        displayType: 'APP_IPHONE_67',
        action: 'upload',
        from: 'ja',
        files,
      },
      {
        type: 'screenshots',
        locale: 'fr-FR',
        device: 'iphone-6.9',
        displayType: 'APP_IPHONE_67',
        action: 'clear',
        from: 'en-US',
        setId: 'set-fr',
      },
      {
        type: 'screenshots',
        locale: 'en-US',
        device: 'iphone-6.9',
        action: 'same',
        from: 'en-US',
        files,
      },
    ]
    await applyPlan(api, ops, { state: STATE(), appId: '6848428967', log: () => {}, fetch })
    const writes = calls.filter((c) => c.method !== 'GET').map((c) => `${c.method} ${c.path}`)
    assert.deepEqual(writes, [
      'PATCH /v1/appInfos/info1',
      'PATCH /v1/appInfoLocalizations/il-en',
      'POST /v1/appStoreVersionLocalizations',
      'POST /v1/appScreenshotSets',
      'POST /v1/appScreenshots',
      'PATCH /v1/appScreenshots/shot1',
      'POST /v1/appScreenshots',
      'PATCH /v1/appScreenshots/shot2',
      'PATCH /v1/appScreenshotSets/new-set/relationships/appScreenshots',
      'DELETE /v1/appScreenshotSets/set-fr',
    ])
    const setBody = calls.find((c) => c.path === '/v1/appScreenshotSets').body
    assert.equal(setBody.data.relationships.appStoreVersionLocalization.data.id, 'vl-ja')
    assert.deepEqual(
      calls.at(-2).body.data.map((d) => d.id),
      ['shot1', 'shot2'],
    )
    assert.equal(uploads.length, 2)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('the App Store Connect token is a valid ES256 JWT', () => {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' })
  const pem = privateKey.export({ type: 'pkcs8', format: 'pem' })
  const token = signToken({ keyId: 'KEY123', issuerId: 'issuer', privateKey: pem }, 1_000_000)
  const [head, body, sig] = token.split('.')
  assert.deepEqual(JSON.parse(Buffer.from(head, 'base64url')), {
    alg: 'ES256',
    kid: 'KEY123',
    typ: 'JWT',
  })
  assert.deepEqual(JSON.parse(Buffer.from(body, 'base64url')), {
    iss: 'issuer',
    iat: 1_000_000,
    exp: 1_000_900,
    aud: 'appstoreconnect-v1',
  })
  assert.ok(
    verify(
      'sha256',
      Buffer.from(`${head}.${body}`),
      { key: publicKey, dsaEncoding: 'ieee-p1363' },
      Buffer.from(sig, 'base64url'),
    ),
  )
})

test('a dry run writes the files and the plan, and sends nothing', async () => {
  const out = mkdtempSync(join(tmpdir(), 'store-test-'))
  const home = mkdtempSync(join(tmpdir(), 'store-home-'))
  try {
    mkdirSync(join(home, 'a9f1eb81-1d13-48c6-a2a1-8482540c8e56/ios'), { recursive: true })
    writeFileSync(
      join(home, 'a9f1eb81-1d13-48c6-a2a1-8482540c8e56/ios/release.json'),
      JSON.stringify({ asc_app_id: '6848428967' }),
    )
    const rendered = []
    const render = ({ fleetFile, codes, devices, out: dir }) => {
      rendered.push({ codes, devices, fleetFile })
      for (const code of codes) {
        const asc = { en: 'en-US', es: 'es-MX', de: 'de-DE', ar: 'ar-SA', ja: 'ja' }[code]
        mkdirSync(join(dir, 'iphone-6.9', asc), { recursive: true })
        for (const id of ['01-hero', '02-booking'])
          writeFileSync(join(dir, 'iphone-6.9', asc, `${id}.png`), code + id)
      }
    }
    const lines = []
    const fetch = async () => assert.fail('a dry run without an API key must not call the network')
    const result = await run({
      argv: ['--kit', FIXTURE, '--out', out],
      env: { FLEET_RIDER_HOME: home },
      fetch,
      log: (l) => lines.push(l),
      render,
    })
    assert.deepEqual(rendered[0].codes, ['en', 'es', 'de', 'ja', 'ar'])
    assert.deepEqual(rendered[0].devices, ['iphone-6.9'])
    assert.equal(result.state, null)
    assert.ok(existsSync(join(out, 'metadata/ios/ja/keywords.txt')))
    assert.ok(existsSync(join(out, 'metadata/android/es-419/title.txt')))
    assert.equal(
      JSON.parse(readFileSync(join(out, 'fleet.json'), 'utf8')).story.pickup,
      'Quantico Station',
    )
    const text = lines.join('\n')
    assert.match(
      text,
      /App Store Connect app 6848428967: not read \(no API key in the environment\)/,
    )
    assert.match(text, /es-ES {3}iphone-6\.9 {6}upload with 2 es-MX screenshots \(01 02\)/)
    assert.match(text, /fr-FR {3}iphone-6\.9 {6}shows en-US screenshots/)
    assert.match(text, /Dry run: nothing was sent to App Store Connect/)

    await assert.rejects(
      run({
        argv: ['--kit', FIXTURE, '--out', out, '--skip-render', '--upload'],
        env: { FLEET_RIDER_HOME: home },
        fetch,
        log: () => {},
      }),
      /No App Store Connect API key/,
    )
    await assert.rejects(
      run({ argv: ['rider_pk_nope'], env: {}, fetch, log: () => {} }),
      /Usage: npm run store/,
    )
  } finally {
    rmSync(out, { recursive: true, force: true })
    rmSync(home, { recursive: true, force: true })
  }
})

test('the kit is fetched from Meter with the setup key', async () => {
  const out = mkdtempSync(join(tmpdir(), 'store-test-'))
  try {
    const key = 'rider_pk_a9f1eb81-1d13-48c6-a2a1-8482540c8e56'
    const asked = []
    const fetch = async (url) => {
      asked.push(url)
      return { ok: true, status: 200, json: async () => JSON.parse(readFileSync(FIXTURE, 'utf8')) }
    }
    const render = ({ codes, out: dir }) => {
      for (const code of codes) {
        const asc = { en: 'en-US', es: 'es-MX', de: 'de-DE', ar: 'ar-SA', ja: 'ja' }[code]
        mkdirSync(join(dir, 'iphone-6.9', asc), { recursive: true })
        writeFileSync(join(dir, 'iphone-6.9', asc, '01-hero.png'), code)
      }
    }
    await run({
      argv: [key, '--out', out, '--api', 'https://meter.test/'],
      env: {},
      fetch,
      log: () => {},
      render,
    })
    assert.deepEqual(asked, [`https://meter.test/api/rider/fleets/${key}/store-kit`])

    const denied = async () => ({
      ok: false,
      status: 404,
      json: async () => ({ success: false, error: { message: 'Fleet not found' } }),
    })
    await assert.rejects(
      run({ argv: [key, '--out', out], env: {}, fetch: denied, log: () => {}, render }),
      /Meter answered 404 for the store kit: Fleet not found/,
    )
  } finally {
    rmSync(out, { recursive: true, force: true })
  }
})
