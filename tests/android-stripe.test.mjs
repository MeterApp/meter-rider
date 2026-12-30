import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import withStripeAndroid from '../scripts/with-stripe-android.cjs'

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
