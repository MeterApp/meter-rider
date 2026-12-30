const { withProjectBuildGradle } = require('expo/config-plugins')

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

module.exports = (config) =>
  withProjectBuildGradle(config, (config) => {
    const gradle = config.modResults
    if (!gradle.contents.includes(rule)) gradle.contents += '\n' + rule + '\n'
    return config
  })
