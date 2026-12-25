// Starts Firebase in the iPhone app. The library's own plugin also changes the
// Android project, and stops there without an Android file.
const { withAppDelegate } = require('expo/config-plugins')

const START = 'factory.startReactNative('

module.exports = (config) =>
  withAppDelegate(config, (config) => {
    const file = config.modResults
    if (file.contents.includes('FirebaseApp.configure()')) return config
    const lines = file.contents.split('\n')
    const before = lines.findIndex((line) => line.includes(START) || /return super\.application\(\s*application,\s*didFinishLaunchingWithOptions/.test(line))
    // Without this the app builds and then crashes when it asks for its push token.
    if (file.language !== 'swift' || before === -1)
      throw Error('Could not add Firebase to AppDelegate.swift. Update plugins/firebase-ios.cjs for this Expo version.')
    lines.splice(before, 0, '    FirebaseApp.configure()')
    file.contents = 'import FirebaseCore\n' + lines.join('\n')
    return config
  })
