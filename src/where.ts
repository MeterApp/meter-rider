// Where the rider is, when they let the app know. Checking never prompts: the
// permission question only comes from the rider tapping "Use precise location".
import * as Location from 'expo-location'
import { useCallback, useEffect, useState } from 'react'
import { Linking } from 'react-native'
import type { Place } from './contracts'
import { locationLabel, type Location as Spot, type Point } from './rides'

export type Here =
  /** Still reading the permission or the position. */
  | { status: 'checking' }
  /** No position: never asked, or asked and declined (then only Settings can turn it on). */
  | { status: 'off'; blocked: boolean }
  /** The rider's position as a pickup, and the neighborhood it's in. */
  | { status: 'on'; place: Place; area: string }

async function locate(): Promise<Here> {
  const position =
    (await Location.getLastKnownPositionAsync({ maxAge: 120000, requiredAccuracy: 100 })) ??
    (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }))
  const { latitude, longitude } = position.coords
  const [found] = await Location.reverseGeocodeAsync({ latitude, longitude }).catch(() => [])
  const street = [found?.streetNumber, found?.street].filter(Boolean).join(' ')
  const address =
    found?.formattedAddress ||
    [street, found?.city, found?.region].filter(Boolean).join(', ') ||
    `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`
  return {
    status: 'on',
    place: { name: street || found?.name || address, address, place_id: null, latitude, longitude },
    area: found?.district || found?.subregion || found?.city || found?.name || street,
  }
}

export function useHere() {
  const [here, setHere] = useState<Here>({ status: 'checking' })
  useEffect(() => {
    let live = true
    void Location.getForegroundPermissionsAsync()
      .then((p) => (p.granted ? locate() : ({ status: 'off', blocked: !p.canAskAgain } as const)))
      .catch((): Here => ({ status: 'off', blocked: false }))
      .then((next) => live && setHere(next))
    return () => {
      live = false
    }
  }, [])
  /** Asks for permission (or opens Settings once declined) and reads the position. */
  const request = useCallback(async () => {
    if (here.status === 'off' && here.blocked) return void Linking.openSettings()
    const p = await Location.requestForegroundPermissionsAsync()
    if (!p.granted) return setHere({ status: 'off', blocked: !p.canAskAgain })
    setHere({ status: 'checking' })
    setHere(await locate().catch((): Here => ({ status: 'off', blocked: false })))
  }, [here])
  return { here, request }
}

const looked = new Map<string, Promise<Point | null>>()
const known = new Map<string, Point | null>()
/** Keeps a place the app already has on the map, so the next screen can draw it at once. */
export function remember(text: string, point: Point) {
  known.set(text.trim(), point)
}
/** The phone's own lookup, for typed, saved and past addresses that came without a position. */
function lookUp(text: string) {
  let point = looked.get(text)
  if (!point) {
    point = Location.geocodeAsync(text)
      .then(([found]) => (found ? { latitude: found.latitude, longitude: found.longitude } : null))
      .catch(() => null)
    looked.set(text, point)
    void point.then((p) => known.set(text, p))
  }
  return point
}

/** A point for each place, for drawing the route only: Meter still gets the address as written. */
export function usePoints(places: Spot[]) {
  const key = places.map((p) => locationLabel(p).trim()).join('|')
  const [found, setFound] = useState<{ key: string; points: Point[] | null }>()
  const exact = places.every((p) => typeof p !== 'string')
  const now = places.map((p) => (typeof p === 'string' ? known.get(p.trim()) : p))
  const ready = now.every((p) => p !== undefined)
  useEffect(() => {
    if (exact || ready) return
    let live = true
    void Promise.all(places.map((p) => (typeof p !== 'string' ? p : (known.get(p.trim()) ?? lookUp(p.trim()))))).then((points) => {
      if (live) setFound({ key, points: points.every((p) => p !== null) ? points : null })
    })
    return () => {
      live = false
    }
  }, [key, exact, ready])
  if (exact) return { points: places as Point[], exact, looking: false }
  if (ready) return { points: now.every((p) => p !== null) ? (now as Point[]) : null, exact, looking: false }
  return { points: found?.key === key ? found.points : null, exact, looking: found?.key !== key }
}
