import { createContext, useContext, useRef, useState } from 'react'
import { Alert, Linking } from 'react-native'
import { openBrowserAsync } from 'expo-web-browser'
import { link, origin, type Fleet } from './fleet'
import { Refusal, type rider } from './rides'
import { report, track } from './telemetry'
import { config } from './auth'
import type { Booking } from './contracts'

export type ProfileCheck = { checking: boolean; failed: boolean; refresh: () => void }

// Only Order can mark a fresh success. Activity and push navigation supply plain bookings.
export type SelectedBooking = Booking & { justOrdered?: boolean }

type State = {
  fleet: Fleet
  check: ProfileCheck
  api: ReturnType<typeof rider>
  logout: () => void
  current?: SelectedBooking
  select: (b: SelectedBooking) => void
  places: string[]
  save: (addresses: string[]) => Promise<void>
  note: string
  setNote: (note: string) => Promise<void>
}
export const Session = createContext<State | null>(null)
export function useSession() {
  return useContext(Session)!
}
export function useOperation() {
  const lock = useRef(false)
  const [busy, setBusy] = useState(false)
  async function run(
    operation: Parameters<typeof report>[0],
    task: () => Promise<void | false>,
    message: string,
  ) {
    if (lock.current) return
    lock.current = true
    setBusy(true)
    try {
      if ((await task()) !== false) track(operation)
    } catch (error) {
      report(operation)
      Alert.alert('Couldn’t finish', error instanceof Refusal ? error.message : message)
    } finally {
      setBusy(false)
      lock.current = false
    }
  }
  return { busy, run }
}
export async function open(url: string) {
  try {
    await openBrowserAsync(link(url))
  } catch {
    report('link_opened')
    Alert.alert('Unable to open Meter', 'Try again from Activity or contact dispatch.')
  }
}
export function openPrivacyPolicy() {
  void open(origin + '/privacy')
}
export function site(fleet: Fleet, path: string) {
  if (!config) return Alert.alert('Preview only', 'Connect a fleet to open its Meter page.')
  void open(origin + '/' + fleet.slug + '/' + path)
}
export function call(phone: string) {
  void Linking.openURL('tel:' + phone.replace(/[^+0-9]/g, '')).catch(() =>
    Alert.alert('Call dispatch', phone),
  )
}
