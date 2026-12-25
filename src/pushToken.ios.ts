// iPhones get an Apple token, which Firebase exchanges for its own. The Firebase
// code is only in builds made with GoogleService-Info.plist, so it loads on use.
const firebase = () =>
  require('@react-native-firebase/messaging') as typeof import('@react-native-firebase/messaging')

export async function pushToken(): Promise<string> {
  const { getMessaging, getToken, registerDeviceForRemoteMessages } = firebase()
  // Firebase refuses until the phone has asked Apple for its token.
  await registerDeviceForRemoteMessages(getMessaging())
  return getToken(getMessaging())
}
export function onNewPushToken(changed: () => void) {
  const { getMessaging, onTokenRefresh } = firebase()
  return onTokenRefresh(getMessaging(), changed)
}
