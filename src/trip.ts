// The ride being booked, and the terms the rider agrees to when they order it.
// Pure, so tests can run it. Shared between screens by src/booking.tsx.
import { address, money } from './contracts.ts'
import { locationLabel, type Location, type Picks, type Review, type Route } from './rides.ts'
import { straightKm, type Point } from './route.ts'

export type Slot = 'pickup' | 'stop' | 'dropoff'
export type Spots = Record<Slot, Location>
export type Trip = {
  /** Asks the fleet for a price instead of ordering a ride. */
  quote: boolean
  spots: Spots
  /** Pickup time for a reservation, or null for now. */
  when: Date | null
  passengers: number
  metered: boolean
  notes: string
  promo: string
  /** Wallet savings to use: omitted keys take the best; null turns one off. */
  picks: Picks
}

export const newTrip = (notes = ''): Trip => ({
  quote: false,
  spots: { pickup: '', stop: '', dropoff: '' },
  when: null,
  passengers: 1,
  metered: false,
  notes,
  promo: '',
  picks: {},
})

export const filled = (spot: Location) => locationLabel(spot).trim().length >= 3

/** Every place on the way, in order, without an empty stop. */
export const legs = (spots: Spots) => [
  spots.pickup,
  ...(filled(spots.stop) ? [spots.stop] : []),
  spots.dropoff,
]

/** The field the rider should fill in next: where to, then where from. */
export function nextSlot(spots: Spots): Slot | null {
  return !filled(spots.dropoff) ? 'dropoff' : !filled(spots.pickup) ? 'pickup' : null
}

/** Why this route can't be priced yet, in the rider's words. */
export function routeProblem(spots: Spots, when: Date | null, now = Date.now()) {
  if (nextSlot(spots)) return 'Enter a pickup and a destination, including the city.'
  const labels = legs(spots).map((s) => locationLabel(s).trim().toLowerCase())
  if (labels.some((label, i) => i > 0 && label === labels[i - 1]))
    return 'Two places in a row are the same. Change one of them.'
  if (when && when.getTime() <= now) return 'That pickup time has passed. Choose a later one.'
  return null
}

export function tripRoute(trip: Trip): Route {
  return {
    pickup: trip.spots.pickup,
    dropoff: trip.spots.dropoff,
    passengers: trip.passengers,
    stops: filled(trip.spots.stop) ? [trip.spots.stop] : undefined,
    pickup_time: trip.when?.toISOString(),
    service_type: trip.metered ? 'METERED' : undefined,
  }
}

/** What Meter says the rider agrees to. The order screen shows all of it beside the button. */
export type Terms = {
  ride: string
  from: string
  to: string
  /** What the rider pays, after savings. */
  price: string
  payment: string | null
  /** Whether `fine` has the cancellation policy. If not, the ride option's own is shown. */
  cancellation: boolean
  /** Pricing, cancellation and anything else Meter asks to show. */
  fine: string[]
  /** The fleet takes payment on Meter's page, so the ride isn't booked until then. */
  checkout: boolean
}

export function terms({ preview }: Review): Terms {
  const trip =
    'ride_request' in preview
      ? preview.ride_request
      : 'quote_request' in preview
        ? preview.quote_request
        : null
  const change = (field: string) => {
    const to = preview.changes.find((c) => c.field === field)?.to
    return to == null || to === '' ? null : String(to)
  }
  const notes = preview.proposal?.notes ?? []
  const saved = trip?.savings && trip.savings.total_savings_minor > 0 ? trip.savings : null
  const fine = [trip?.price.disclosure, change('cancellation_policy'), ...notes.map((n) => n.text)]
  return {
    ride: change('ride_option') ?? '',
    from: trip ? address(trip.pickup) : (change('pickup') ?? ''),
    to: trip?.dropoff ? address(trip.dropoff) : (change('dropoff') ?? ''),
    price: saved
      ? money(saved.amount_charged_minor, saved.currency)
      : (trip?.price.display ?? change('price') ?? ''),
    payment: change('payment'),
    cancellation: !!change('cancellation_policy'),
    fine: [...new Set(fine.filter((line): line is string => !!line?.trim()))],
    checkout: notes.some((n) => n.code === 'meter_checkout'),
  }
}

/** A renewed proposal may be ordered without asking again only if nothing the rider read has changed. */
export const sameTerms = (a: Terms, b: Terms) => JSON.stringify(a) === JSON.stringify(b)

/** Meter's proposals lapse. One about to is renewed rather than sent. */
export const lapsed = (review: Review, now = Date.now()) =>
  !review.preview.proposal || Date.parse(review.preview.proposal.expires_at) <= now + 5000

/**
 * Points looked up on the phone from typed text can land in the wrong town.
 * A straight line can't be longer than Meter's road distance, so if it is,
 * the map would be wrong and isn't shown.
 */
export function plausible(points: Point[], roadMeters: number | null | undefined) {
  if (roadMeters == null) return true
  let meters = 0
  for (let i = 1; i < points.length; i++) meters += straightKm(points[i - 1]!, points[i]!) * 1000
  return meters <= roadMeters * 1.1 + 500
}

/** Where a ride stands, in the rider's words, for the top of its details. */
export function rideTitle(state: string, asap: boolean, fleet: string) {
  const waiting = `${fleet} has your request. Your driver shows here once assigned.`
  const titles: Record<string, [string, string?]> = {
    payment_required: ['Payment needed', 'Pay for this ride to keep it.'],
    pending_payment: ['Payment needed', 'Pay for this ride to keep it.'],
    pending: [asap ? 'Ride requested' : 'Ride reserved', waiting],
    dispatching: ['Finding your driver', waiting],
    assigned: ['Driver assigned'],
    confirmed: ['Ride confirmed'],
    arriving: ['Your driver is on the way'],
    in_progress: ['On your trip'],
    completed: ['Ride completed'],
    canceled: ['Ride canceled'],
  }
  const [title, message] = titles[state] ?? ['Your ride']
  return { title, message: message ?? null }
}

/** Where past rides went, newest first, without repeats or places already listed. */
export function recentPlaces(
  rides: { dropoff: { name: string | null; address: string | null } | null }[],
  listed: string[],
  most = 4,
) {
  const seen = new Set(listed.map((p) => p.trim().toLowerCase()))
  const found: string[] = []
  for (const { dropoff } of rides) {
    const label = address(dropoff).trim()
    if (label.length < 3 || seen.has(label.toLowerCase())) continue
    seen.add(label.toLowerCase())
    found.push(label)
    if (found.length === most) break
  }
  return found
}
