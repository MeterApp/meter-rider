// The address Meter sends this phone's notifications to: a Firebase Cloud
// Messaging token. On Android the phone's own push token is one.
import * as Notifications from 'expo-notifications'

export async function pushToken(): Promise<string> {
  return (await Notifications.getDevicePushTokenAsync()).data
}
export function onNewPushToken(changed: () => void) {
  const listener = Notifications.addPushTokenListener(changed)
  return () => listener.remove()
}
