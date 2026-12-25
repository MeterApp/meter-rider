// The ride being booked, shared by the search and order screens, and the two
// requests the order screen keeps up to date: prices, then the terms to agree to.
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { config } from './auth'
import { address, type Booking, type Estimate, type Place } from './contracts'
import { useOpen } from './nav'
import { PaymentMethodRequired, Refusal, type Location, type Review } from './rides'
import { useSession } from './session'
import { report, track } from './telemetry'
import { newTrip, nextSlot, routeProblem, terms, tripRoute, type Terms, type Trip } from './trip'

const previewPickup: Place = {
  name: '25 Kent Ave',
  address: '25 Kent Ave, Brooklyn, NY 11249',
  place_id: null,
  latitude: 40.7222,
  longitude: -73.9625,
}
export const soon = () => new Date(Date.now() + 3600000)

type Start = { later?: boolean; quote?: boolean; to?: Location; again?: Booking; promo?: string }
type Booker = {
  trip: Trip
  change: (next: Partial<Trip>) => void
  /** Starts a new ride and opens the first screen it needs. */
  book: (start?: Start) => void
}
const TripContext = createContext<Booker | null>(null)
export const useTrip = () => useContext(TripContext)!

export function TripProvider({ children }: { children: ReactNode }) {
  const { note } = useSession()
  const [trip, setTrip] = useState(() => newTrip(note))
  const open = useOpen()
  const tapped = useRef(0)
  const value = useMemo<Booker>(
    () => ({
      trip,
      change: (next) => setTrip((t) => ({ ...t, ...next })),
      book({ later, quote = false, to, again, promo = '' } = {}) {
        // A second tap before the screen has slid in is the same tap.
        if (Date.now() - tapped.current < 600) return
        tapped.current = Date.now()
        const spots = {
          pickup: again ? address(again.pickup) : config ? '' : previewPickup,
          stop: '',
          dropoff: again ? address(again.dropoff) : (to ?? ''),
        }
        setTrip({
          ...newTrip(quote ? '' : note),
          quote,
          spots,
          when: later ? soon() : null,
          passengers: again?.passenger_count || 1,
          promo,
        })
        // A ride with both ends known has nothing to search for.
        open(nextSlot(spots) ? 'plan' : 'order', 'trip')
      },
    }),
    [trip, note, open],
  )
  return <TripContext.Provider value={value}>{children}</TripContext.Provider>
}

/** Prices for the trip, asked for again whenever something that changes them does. */
export function usePrices(trip: Trip) {
  const { api } = useSession()
  const route = tripRoute(trip)
  const problem = routeProblem(trip.spots, trip.when)
  const routeKey = JSON.stringify(route)
  const key = routeKey + JSON.stringify(trip.picks)
  const [found, setFound] = useState<{ key: string; routeKey: string; estimate: Estimate }>()
  const [failed, setFailed] = useState<{ key: string; message: string }>()
  const [attempt, retry] = useState(0)
  const asked = useRef(false)
  useEffect(() => {
    if (problem) return
    let live = true
    setFailed(undefined)
    // The first prices load at once. Later changes wait for the rider to stop tapping.
    const timer = setTimeout(
      () => {
        asked.current = true
        api
          .prices(route, trip.quote ? undefined : trip.picks)
          .then((estimate) => {
            if (!live) return
            setFound({ key, routeKey, estimate })
            track('prices_loaded')
          })
          .catch((error: unknown) => {
            if (!live) return
            report('prices_loaded')
            setFailed({
              key,
              message:
                error instanceof Refusal
                  ? error.message
                  : 'Check your addresses, pickup time and connection, then try again.',
            })
          })
      },
      asked.current ? 400 : 0,
    )
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [api, key, problem, attempt])
  return {
    problem: problem ?? (failed?.key === key ? failed.message : null),
    /** Kept while only savings change, so the list doesn't blink. */
    estimate: !problem && found?.routeKey === routeKey ? found.estimate : undefined,
    fresh: !problem && found?.key === key,
    /** Nothing to retry until the rider changes the route or time. */
    retry: problem ? undefined : () => retry(attempt + 1),
  }
}

export type Offer =
  | { status: 'checking' }
  | { status: 'ready'; review: Review; terms: Terms }
  | { status: 'card' }
  | { status: 'failed'; message: string }

/**
 * Meter's terms for the chosen ride. Checking them sends nothing to dispatch.
 * They are checked before the rider orders, so one tap can order exactly what
 * the screen shows. `ride` is null until there is a ride to check.
 */
export function useOffer(trip: Trip, ride: string | null, savings: boolean) {
  const { api } = useSession()
  const input = {
    ...tripRoute(trip),
    ride_option_id: ride ?? '',
    notes: trip.notes.trim() || undefined,
    promo_code: trip.promo.trim() || undefined,
    savings: savings ? trip.picks : undefined,
  }
  const [attempt, retry] = useState(0)
  const key = JSON.stringify([ride, input, trip.quote, attempt])
  const [offer, setOffer] = useState<{ key: string; offer: Offer }>()
  const words = trip.notes + trip.promo
  const lastWords = useRef(words)
  async function check(): Promise<Offer> {
    try {
      const review = await api.prepare(input, trip.quote)
      return { status: 'ready', review, terms: terms(review) }
    } catch (error) {
      if (error instanceof PaymentMethodRequired) return { status: 'card' }
      report('review_opened')
      const message = !(error instanceof Refusal)
        ? 'Couldn’t check this ride with Meter. Nothing was ordered.'
        : /savings/i.test(error.message)
          ? // Meter's checkout page can't take wallet savings yet.
            'Savings can’t be used for this ride yet. Turn off credit, offers and vouchers to order it.'
          : error.message
      return { status: 'failed', message }
    }
  }
  useEffect(() => {
    if (!ride) return
    let live = true
    // Wait out typing in a note or promo code; a tapped choice is checked almost at once.
    const typing = lastWords.current !== words
    lastWords.current = words
    const timer = setTimeout(
      () => void check().then((next) => live && setOffer({ key, offer: next })),
      typing ? 900 : 200,
    )
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [api, key])
  return {
    offer: ride && offer?.key === key ? offer.offer : ({ status: 'checking' } as Offer),
    /** Checks the same ride again now, for a proposal that has lapsed. */
    async renew() {
      const next = await check()
      setOffer({ key, offer: next })
      return next
    },
    recheck: () => retry(attempt + 1),
  }
}
