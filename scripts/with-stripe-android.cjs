const { withDangerousMod, withProjectBuildGradle } = require('expo/config-plugins')
const { appendFile, readFile } = require('node:fs/promises')
const { join } = require('node:path')

// Expo SDK 58 pins Stripe 0.81.0. AGP 9 resolves its compileOnly dependencies for
// release lint. Mirror Stripe's upstream exclusion until Expo ships the fix.
// https://github.com/stripe/stripe-react-native/issues/2084
const rule = `subprojects {
    configurations.matching { it.name == "compileOnly" }.all {
        dependencies.withType(ExternalModuleDependency).all { dep ->
            if (dep.group == "com.stripe" && dep.name == "stripe-android-issuing-push-provisioning") {
                dep.exclude group: "com.google.android.gms", module: "play-services-tapandpay"
            }
        }
    }
}`

// Stripe's bridge checks for this optional Issuing SDK at runtime. Match the
// upstream consumer rule for R8 while Expo still pins the older bridge.
// https://github.com/stripe/stripe-react-native/blob/master/android/proguard-rules.txt
const releaseRules = [
  '-dontwarn com.stripe.android.pushProvisioning.**',
  // The older Room bundled with WorkManager keeps the class but R8 can
  // remove its no-arg constructor. Room calls it by reflection on startup.
  '-keep class androidx.work.impl.WorkDatabase_Impl { void <init>(); }',
]

module.exports = (config) => {
  config = withProjectBuildGradle(config, (config) => {
    const gradle = config.modResults
    if (!gradle.contents.includes(rule)) gradle.contents += '\n' + rule + '\n'
    return config
  })
  return withDangerousMod(config, [
    'android',
    async (config) => {
      const file = join(config.modRequest.platformProjectRoot, 'app', 'proguard-rules.pro')
      const lines = (await readFile(file, 'utf8')).split(/\r?\n/)
      const missing = releaseRules.filter((rule) => !lines.includes(rule))
      if (missing.length) await appendFile(file, '\n' + missing.join('\n') + '\n')
      return config
    },
  ])
}
