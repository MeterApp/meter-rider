// Firebase is in iPhone builds only when the fleet's file is here (docs/push.md).
// Android gets its push token without it, through expo-notifications.
const { existsSync } = require('node:fs')
const { join } = require('node:path')

const ios = existsSync(join(__dirname, 'GoogleService-Info.plist'))
const firebase = { platforms: { android: null, ...(ios ? {} : { ios: null }) } }

module.exports = {
  dependencies: {
    '@react-native-firebase/app': firebase,
    '@react-native-firebase/messaging': firebase,
  },
}
