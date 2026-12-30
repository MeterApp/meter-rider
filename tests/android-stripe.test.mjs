import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import withStripeAndroid from '../scripts/with-stripe-android.cjs'

test('R8 keeps the WorkManager constructor and handles optional Stripe Issuing on repeat prebuilds', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'stripe-prebuild-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  mkdirSync(join(root, 'app'))
  const file = join(root, 'app', 'proguard-rules.pro')
  writeFileSync(file, '# existing rules\n')
  const config = withStripeAndroid({ name: 'Rider', slug: 'rider' })
  for (let pass = 0; pass < 2; pass++) {
    await config.mods.android.dangerous({
      ...config,
      modRequest: { platform: 'android', modName: 'dangerous', platformProjectRoot: root },
      modResults: {},
    })
  }
  assert.deepEqual(readFileSync(file, 'utf8').trim().split('\n').filter(Boolean), [
    '# existing rules',
    '-dontwarn com.stripe.android.pushProvisioning.**',
    '-keep class androidx.work.impl.WorkDatabase_Impl { void <init>(); }',
  ])
})

test('prebuild excludes private TapAndPay only from the Stripe Issuing compile dependency', async () => {
  const { expo } = JSON.parse(readFileSync(new URL('../app.json', import.meta.url), 'utf8'))
  assert.ok(expo.plugins.includes('./scripts/with-stripe-android.cjs'))
  const config = withStripeAndroid(expo)
  const apply = async (contents) => {
    const result = await config.mods.android.projectBuildGradle({
      ...config,
      modRequest: { platform: 'android', modName: 'projectBuildGradle' },
      modResults: { language: 'groovy', contents },
    })
    return result.modResults.contents
  }
  const original = 'buildscript { repositories { google() } }\n'
  const once = await apply(original)
  assert.ok(once.startsWith(original))
  assert.match(once, /it.name == "compileOnly"/)
  assert.match(
    once,
    /dep.group == "com.stripe" && dep.name == "stripe-android-issuing-push-provisioning"/,
  )
  assert.match(
    once,
    /dep.exclude group: "com.google.android.gms", module: "play-services-tapandpay"/,
  )
  assert.equal(await apply(once), once)
})
