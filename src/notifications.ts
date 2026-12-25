// The phone's side of notifications: permission, this phone's address for
// them, and what a tap opens. A build has them only when it was made with the
// fleet's Firebase files (docs/push.md); otherwise nothing here runs.
import Constants from 'expo-constants'
import * as Notifications from 'expo-notifications'
import { router } from 'expo-router'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Alert, AppState, Linking, Platform } from 'react-native'
import { accessToken, config } from './auth'
import { useTrip } from './booking'
import { useOpen } from './nav'
import { destination, previewPush, pushApi, sentWith, type Permission } from './push'
import { onNewPushToken, pushToken } from './pushToken'
import { useSession } from './session'
import { report, track } from './telemetry'

const os = Platform.OS === 'ios' ? 'ios' : 'android'
export const push = config ? pushApi(accessToken) : previewPush()
/** Whether to show notification settings: always in preview, else only in a build that can get them. */
export const hasPush = config ? !!config.push?.[os] : true
const live = !!config && hasPush

export type Asked = Permission | 'ask'
function answer(p: Notifications.NotificationPermissionsStatus): Asked {
  if (p.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL) return 'provisional'
  if (p.granted) return 'granted'
  return p.canAskAgain ? 'ask' : 'denied'
}

if (live) {
  // A ride update matters most with the app open, so show it there too.
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  })
}

async function channels() {
  if (os !== 'android') return
  const { HIGH, DEFAULT } = Notifications.AndroidImportance
  await Notifications.setNotificationChannelAsync('trip_dispatch_updates', { name: 'Trip updates', importance: HIGH })
  await Notifications.setNotificationChannelAsync('promotions_and_updates', { name: 'Offers', importance: DEFAULT })
}

/** Apple or Google can leave this unanswered, for example with no connection. */
const token = (seconds: number) =>
  Promise.race([
    pushToken(),
    new Promise<never>((_, fail) => setTimeout(() => fail(Error('No push token')), seconds * 1000)),
  ])

let registered = false
async function register(permission: Permission) {
  await push.save({
    device: {
      token: await token(15),
      platform: os,
      permission,
      ...(Constants.expoConfig?.version ? { app_version: Constants.expoConfig.version } : {}),
    },
  })
  registered = true
}

/** Asks the rider, says what they answered, then registers this phone. */
export async function turnOn(answered: (permission: Asked) => void) {
  if (!live) return answered('granted')
  // Android shows its question only once a channel exists.
  await channels()
  const permission = answer(await Notifications.requestPermissionsAsync())
  answered(permission)
  if (permission !== 'ask' && permission !== 'denied') await register(permission)
}

/** Before sign-out, so the next rider on this phone doesn't get this one's rides. */
export async function forgetPhone() {
  if (!live) return
  if (answer(await Notifications.getPermissionsAsync()) === 'ask') return
  // Signing out shouldn't keep the rider waiting.
  await push.forget(await token(4))
}

/** The rider's answer on this phone, read again when they come back from Settings. */
export function usePermission() {
  const [permission, setPermission] = useState<Asked | undefined>(live ? undefined : 'ask')
  const read = useCallback(async () => {
    if (live) setPermission(answer(await Notifications.getPermissionsAsync()))
  }, [])
  useEffect(() => {
    void read().catch(() => undefined)
    const listener = AppState.addEventListener('change', (state) => {
      if (state === 'active') void read().catch(() => undefined)
    })
    return () => listener.remove()
  }, [read])
  return { permission, setPermission, openSettings: () => void Linking.openSettings() }
}

/** Keeps this phone registered while signed in, and opens what a tapped notification is about. */
export function usePush() {
  const { api, select } = useSession()
  const { book } = useTrip()
  const open = useOpen()
  const handled = useRef<string>(undefined)
  const go = useRef<(data: unknown) => Promise<void>>(undefined)
  go.current = async (data) => {
    const to = destination(data)
    if (!to) return
    if ('ride' in to) {
      // Only a ride in this rider's own history with this fleet opens.
      const ride = (await api.activity()).find((b) => b.booking_id === to.ride)
      if (!ride) return router.navigate('/activity')
      select(ride)
      return open('details', 'ride')
    }
    const offer = await push.openOffer(to.offer)
    track('offer_opened')
    if (offer.ended) Alert.alert('This offer has ended', 'You can still book your ride.')
    book({ to: offer.dropoff ?? undefined, promo: offer.promo_code ?? undefined })
  }
  useEffect(() => {
    if (!live) return
    registered = false
    const sync = () =>
      void (async () => {
        const permission = answer(await Notifications.getPermissionsAsync())
        if (permission === 'ask') return
        await channels()
        await register(permission)
      })().catch(() => report('push_registered'))
    sync()
    const refreshed = onNewPushToken(sync)
    const returned = AppState.addEventListener('change', (state) => {
      if (state === 'active' && !registered) sync()
    })
    const tap = (response: Notifications.NotificationResponse | null) => {
      const request = response?.notification.request
      // The tap that launched the app can arrive twice: as the last response and as an event.
      if (!request || handled.current === request.identifier) return
      handled.current = request.identifier
      void go.current?.(sentWith(request)).catch(() => {
        report('offer_opened')
        Alert.alert('Couldn’t open this', 'Check your connection, then look in Activity.')
      })
    }
    void Notifications.getLastNotificationResponseAsync()
      .then((response) => {
        tap(response)
        // Otherwise the same tap opens again on the next sign-in or reload.
        if (response) return Notifications.clearLastNotificationResponseAsync()
      })
      .catch(() => undefined)
    const tapped = Notifications.addNotificationResponseReceivedListener(tap)
    return () => {
      refreshed()
      returned.remove()
      tapped.remove()
    }
  }, [])
}
