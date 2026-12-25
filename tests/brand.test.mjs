import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import appConfig from '../app.config.ts'

const base = { name: 'Rider', slug: 'meter-rider' }
const rider = {
  fleetId: '7d1f0c2e-0000-4000-8000-000000000001',
  clientId: '7d1f0c2e-0000-4000-8000-000000000002',
  identifier: 'com.example.rider',
  name: 'Live Name',
}
/** The app config built from a folder holding these files. */
function build(files) {
  const home = process.cwd()
  const dir = mkdtempSync(join(tmpdir(), 'brand-'))
  try {
    mkdirSync(join(dir, 'brand'))
    for (const [name, value] of Object.entries(files))
      writeFileSync(join(dir, name), typeof value === 'string' ? value : JSON.stringify(value))
    process.chdir(dir)
    return appConfig({ config: base })
  } finally {
    process.chdir(home)
    rmSync(dir, { recursive: true })
  }
}

test('without brand.json the preview keeps its sample name and no icon', () => {
  const app = build({})
  assert.equal(app.name, 'Rider Preview')
  assert.equal('icon' in app, false)
  assert.equal('adaptiveIcon' in app.android, false)
  assert.equal('brand' in app.extra, false)
})

test('brand.json dresses the offline preview', () => {
  const app = build({ 'brand.json': { name: 'Juniper Taxi', color: '#0b6e4f' } })
  assert.equal(app.name, 'Juniper Taxi')
  assert.deepEqual(app.extra.brand, { name: 'Juniper Taxi', color: '#0b6e4f' })
})

test('a connected app takes only its icons from brand.json', () => {
  const app = build({
    'rider.json': rider,
    'brand/icon.png': 'png',
    'brand/android.png': 'png',
    'brand.json': {
      name: 'Preview Name',
      color: '#0b6e4f',
      icon: './brand/icon.png',
      androidIcon: './brand/android.png',
    },
  })
  assert.equal(app.name, 'Live Name')
  assert.equal(app.icon, './brand/icon.png')
  assert.deepEqual(app.android.adaptiveIcon, {
    foregroundImage: './brand/android.png',
    backgroundColor: '#0b6e4f',
  })
  assert.equal('brand' in app.extra, false)
})

test('a missing image or a misspelled field stops the build', () => {
  assert.throws(() => build({ 'brand.json': { icon: './brand/none.png' } }), /Image not found/)
  assert.throws(() => build({ 'brand.json': { colour: '#0b6e4f' } }), /colour/)
})

const plist = (id) => '<dict><key>BUNDLE_ID</key>\n\t<string>' + id + '</string></dict>'
const plugin = (app, name) => app.plugins.find((p) => (Array.isArray(p) ? p[0] : p) === name)

test('notifications are on only for the platforms with a Firebase file', () => {
  const without = build({ 'rider.json': rider })
  assert.deepEqual(without.extra.rider.push, { ios: false, android: false })
  assert.equal(plugin(without, 'expo-notifications')[1].enableRemoteNotifications, false)
  assert.equal(plugin(without, './plugins/firebase-ios.cjs'), undefined)

  const iphone = build({ 'rider.json': rider, 'GoogleService-Info.plist': plist('com.example.rider') })
  assert.deepEqual(iphone.extra.rider.push, { ios: true, android: false })
  assert.equal(plugin(iphone, 'expo-notifications')[1].enableRemoteNotifications, true)
  assert.equal(iphone.ios.googleServicesFile, './GoogleService-Info.plist')
  assert.equal('googleServicesFile' in iphone.android, false)

  // The preview has no fleet to hear from.
  assert.equal('googleServicesFile' in build({ 'GoogleService-Info.plist': plist('com.example.rider') }).ios, false)
})

test("another app's Firebase file stops the build", () => {
  assert.throws(
    () => build({ 'rider.json': rider, 'GoogleService-Info.plist': plist('com.example.other') }),
    /different app/,
  )
  assert.throws(
    () => build({ 'rider.json': rider, 'google-services.json': '{"package_name": "com.example.rider2"}' }),
    /different app/,
  )
})
