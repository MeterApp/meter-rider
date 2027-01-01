// The address Meter sends this phone's notifications to: Apple's token on an
// iPhone, a Firebase Cloud Messaging token on Android.
import * as Notifications from 'expo-notifications'

export async function pushToken(): Promise<string> {
  return (await Notifications.getDevicePushTokenAsync()).data
}
export function onNewPushToken(changed: () => void) {
  const listener = Notifications.addPushTokenListener(changed)
  return () => listener.remove()
}
