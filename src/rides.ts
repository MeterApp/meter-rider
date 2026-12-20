import { MeterMcpClient, MeterMcpError } from '@meterapp/meter-sdk/client'
import {
  history as bookingPageSchema,
  estimate as rideEstimateSchema,
  ride as rideRequestWriteSchema,
  status as rideStatusSchema,
  quote as quoteRequestWriteSchema,
  cancel as bookingCancellationWriteSchema,
  places as placeSearchSchema,
  wallet as walletSchema,
  referral as referralSchema,
  redemption as redemptionSchema,
  preferences as preferencesSchema,
  type Area,
  type Place,
} from './contracts.ts'
import { resource } from './fleet.ts'

/** Meter declined the request; its message is written for riders. */
export class Refusal extends Error {}
export class PaymentMethodRequired extends Refusal {}

/** Typed text, or a place the rider picked from search_places. */
export type Location = string | Place
export function locationLabel(location: Location) {
  return typeof location === 'string' ? location : location.address
}
// estimate_ride and request_ride take a picked place as-is, so the price is for
// the exact point the rider chose rather than a re-geocoded string.
function locationArg(location: Location) {
  if (typeof location === 'string') return location
  const { name, address, place_id, latitude, longitude } = location
  return { name, address, ...(place_id ? { place_id } : {}), latitude, longitude }
}
export type Point = { latitude: number; longitude: number }
export type Search = { places: Place[]; area: Area | null; unavailable?: boolean }

// Only narrow suggestions still visible for the same field while the next request runs.
export function narrowPlaces(previous: string, places: Place[], query: string) {
  if (!previous || !query.toLowerCase().startsWith(previous.toLowerCase())) return []
  const words = query.toLowerCase().split(/[\s,]+/).filter(Boolean)
  return places.filter((place) => {
    const label = (place.name + ' ' + place.address).toLowerCase()
    return words.every((word) => label.includes(word))
  })
}

/** Searches the app sends in a minute, under Meter's limit of 10 per rider. */
export const SEARCHES_PER_MINUTE = 8

/** Straight-line distance in the rider's units, e.g. "0.9 mi" or "1.4 km". */
export function distance(from: Point, to: Point, locale = Intl.NumberFormat().resolvedOptions().locale) {
  const rad = (d: number) => (d * Math.PI) / 180
  const a =
    Math.sin(rad(to.latitude - from.latitude) / 2) ** 2 +
    Math.cos(rad(from.latitude)) * Math.cos(rad(to.latitude)) * Math.sin(rad(to.longitude - from.longitude) / 2) ** 2
  const km = 12742 * Math.asin(Math.sqrt(a))
  const miles = /-(US|GB|LR|MM)\b/.test(locale)
  const value = miles ? km / 1.609344 : km
  const shown = value < 0.1 ? '<0.1' : value < 10 ? value.toFixed(1) : Math.round(value)
  return { km, label: shown + (miles ? ' mi' : ' km') }
}

export type Route = {
  pickup: Location
  dropoff: Location
  passengers: number
  pickup_time?: string
  stops?: Location[]
  service_type?: 'POINT_TO_POINT' | 'METERED'
}
export type Action =
  | 'request_ride'
  | 'request_quote'
  | 'cancel_booking'
  | 'redeem_code'
  | 'set_wallet_preferences'
/** Which wallet savings a ride uses. Omit a key for the best one; null for none. */
export type Picks = { offer_id?: string | null; voucher_id?: string | null; use_credit?: boolean }
export type Args = Route & {
  ride_option_id: string
  notes?: string
  promo_code?: string
  savings?: Picks
}
const schema = {
  search_places: placeSearchSchema,
  estimate_ride: rideEstimateSchema,
  request_ride: rideRequestWriteSchema,
  request_quote: quoteRequestWriteSchema,
  list_bookings: bookingPageSchema,
  get_ride_status: rideStatusSchema,
  cancel_booking: bookingCancellationWriteSchema,
  get_wallet: walletSchema,
  get_referral: referralSchema,
  redeem_code: redemptionSchema,
  set_wallet_preferences: preferencesSchema,
}
type Output<K extends keyof typeof schema> = ReturnType<(typeof schema)[K]['parse']>
export type Review = { action: Action; args: Record<string, unknown>; preview: Output<Action> }
export function rider(
  fleetId: string,
  getToken: () => Promise<string>,
  transport: typeof fetch = fetch,
) {
  const known = new Set<string>()
  let searchPausedUntil = 0
  // Leave headroom for lookups Meter makes to resolve manually typed addresses.
  const searched: number[] = []
  function routeArgs<T extends Route>(route: T) {
    return {
      ...route,
      pickup: locationArg(route.pickup),
      dropoff: locationArg(route.dropoff),
      ...(route.stops ? { stops: route.stops.map(locationArg) } : {}),
    }
  }
  async function client(signal?: AbortSignal) {
    return new MeterMcpClient({
      url: resource,
      accessToken: await getToken(),
      fetch: async (url, init) => {
        const controller = new AbortController()
        if (signal?.aborted) throw Error('Search canceled')
        const cancel = () => controller.abort()
        signal?.addEventListener('abort', cancel)
        const timer = setTimeout(cancel, signal ? 4000 : 35000)
        try {
          return await transport(url, { ...init, signal: controller.signal })
        } finally {
          clearTimeout(timer)
          signal?.removeEventListener('abort', cancel)
        }
      },
    })
  }
  async function call<K extends keyof typeof schema>(
    name: K,
    args: Record<string, unknown>,
    signal?: AbortSignal,
  ): Promise<Output<K>> {
    const result = await (await client(signal)).callTool(name, args)
    if (result.isError) {
      if (name === 'search_places' && result.structuredContent?.code === 'rate_limited') {
        const seconds = result.structuredContent.retry_after_seconds
        pauseSearch(typeof seconds === 'number' && seconds > 0 ? seconds : 60)
      }
      if (name === 'request_ride' && result.structuredContent?.reason === 'payment_method_required')
        throw new PaymentMethodRequired('Add a payment method before requesting this ride.')
      const text = (result.content as { type: string; text?: string }[] | undefined)?.find(
        (c) => c.type === 'text' && c.text,
      )?.text
      // Meter's message ends with a hint for AI agents ("Next: …"); riders see only the first part.
      const message = text?.split(/\n\s*Next:/)[0]?.trim().slice(0, 300)
      throw new Refusal(message || 'Request refused')
    }
    return schema[name].parse(result.structuredContent) as Output<K>
  }
  // Older Meter servers refuse arguments they don't know, so wallet savings are
  // sent only when the server lists the wallet tools.
  let listed: Promise<Map<string, Set<string>>> | undefined
  function tools() {
    listed ??= client()
      .then((c) => c.listTools())
      .then(
        (list) =>
          new Map(list.map((t) => [t.name, new Set(Object.keys(t.inputSchema?.properties ?? {}))])),
      )
      .catch((error) => {
        listed = undefined
        throw error
      })
    return listed
  }
  const has = (tool: string) => tools().then((t) => t.has(tool))
  const reviews = new WeakSet<Review>()
  async function preview(action: Action, args: Record<string, unknown>) {
    const response = await call(action, { ...args, dry_run: true })
    if (!response.dry_run || response.applied || !response.proposal?.id)
      throw Error('Missing preview')
    if ('ride_request' in response && response.ride_request?.fleet_id !== fleetId)
      throw Error('Unexpected fleet')
    if ('quote_request' in response && response.quote_request?.fleet_id !== fleetId)
      throw Error('Unexpected fleet')
    const review = Object.freeze({ action, args: Object.freeze(args), preview: response })
    reviews.add(review)
    return review
  }
  function pauseSearch(seconds: number) {
    searchPausedUntil = Math.max(searchPausedUntil, Date.now() + seconds * 1000)
  }
  const api = {
    // Overlap tool discovery with typing. No address or position is sent here.
    prepareSearch: () => tools().then((list) => list.get('search_places')).catch(() => undefined),
    async places(query: string, near?: Point | null, signal?: AbortSignal): Promise<Search> {
      const empty = { places: [], area: null }
      const unavailable = { ...empty, unavailable: true }
      if (query.trim().length < 3 || signal?.aborted) return empty
      if (Date.now() < searchPausedUntil) return unavailable
      const supported = await api.prepareSearch()
      // With GPS, the device already provides the area label. Asking for it again
      // would add a reverse geocode in the backend on the path to suggestions.
      const point = supported?.has('near') ? near : null
      if (signal?.aborted) return empty
      while (searched.length && Date.now() - searched[0]! >= 60000) searched.shift()
      if (searched.length >= SEARCHES_PER_MINUTE) return unavailable
      searched.push(Date.now())
      try {
        const result = await call('search_places', {
          query: query.trim(),
          limit: 5,
          ...(point ? { near: { latitude: point.latitude, longitude: point.longitude } } : {}),
          ...(!point && supported?.has('area') ? { area: true } : {}),
        }, signal)
        if (signal?.aborted) return empty
        return { places: result.places, area: result.area ?? null }
      } catch (error) {
        if (signal?.aborted) return empty
        // Temporary network faults shouldn't disable search for the next minute.
        if (error instanceof MeterMcpError && error.status === 429) pauseSearch(60)
        return unavailable
      }
    },
    supportsQuotes: () => has('request_quote'),
    /** Credit, offers and vouchers with this fleet, or null when the server has no wallet yet. */
    async wallet() {
      if (!(await has('get_wallet'))) return null
      const result = await call('get_wallet', { fleet_id: fleetId })
      if (result.fleet_id !== fleetId) throw Error('Unexpected fleet')
      return result
    },
    async referral() {
      if (!(await has('get_referral'))) return null
      const result = await call('get_referral', { fleet_id: fleetId })
      if (result.fleet_id !== fleetId) throw Error('Unexpected fleet')
      return result
    },
    /** Previews adding an offer, voucher or friend's code; confirm() adds it. */
    redeem(code: string) {
      return preview('redeem_code', { fleet_id: fleetId, code: code.trim() })
    },
    async useCredit(on: boolean) {
      await api.confirm(
        await preview('set_wallet_preferences', { fleet_id: fleetId, use_credit_on_rides: on }),
      )
    },
    /** With picks, each option carries its savings when the server supports them. */
    async prices(route: Route, picks?: Picks) {
      const savings = picks && (await has('get_wallet')) ? { savings: picks } : {}
      const result = await call('estimate_ride', { ...routeArgs(route), ...savings, fleet_id: fleetId })
      if (result.fleet_id !== fleetId) throw Error('Unexpected fleet')
      return result
    },
    async activity() {
      const result = await call('list_bookings', {
        fleet_id: fleetId,
        scope: 'rider',
        status: ['pending', 'confirmed', 'in_progress', 'completed', 'canceled', 'pending_payment'],
        limit: 50,
      })
      const bookings = result.items.filter((b) => b.fleet_id === fleetId)
      for (const b of bookings) known.add(b.booking_id)
      return bookings
    },
    async status(id: string) {
      if (!known.has(id)) throw Error('Unknown ride')
      const status = await call('get_ride_status', { booking_id: id })
      if (status.booking_id !== id) throw Error('Wrong ride')
      return status
    },
    cancel(id: string) {
      if (!known.has(id)) throw Error('Unknown ride')
      return preview('cancel_booking', { booking_id: id })
    },
    async prepare(input: Args, quote: boolean) {
      const { notes, promo_code, savings: picks, ...rest } = input
      const route = routeArgs(rest)
      const savings = !quote && picks && (await has('get_wallet')) ? { savings: picks } : {}
      return quote
        ? preview('request_quote', {
            ...route,
            fleet_id: fleetId,
            follow_up: true,
            special_request: notes,
          })
        : preview('request_ride', { ...route, ...savings, notes, promo_code, fleet_id: fleetId })
    },
    async confirm(review: Review) {
      if (
        !reviews.delete(review) ||
        !review.preview.proposal ||
        Date.parse(review.preview.proposal.expires_at) <= Date.now()
      )
        throw Error('Review again')
      const result = await call(review.action, {
        ...review.args,
        dry_run: false,
        proposal_id: review.preview.proposal.id,
      })
      if (result.dry_run || !result.applied) throw Error('Check activity')
      if ('ride_request' in result) {
        const trip = result.ride_request
        if (
          !trip ||
          trip.fleet_id !== fleetId ||
          trip.next_step === 'confirm' ||
          (trip.next_step === 'send_checkout_link' ? !trip.action_link : !trip.booking_id)
        )
          throw Error('Check activity')
      }
      if (
        'quote_request' in result &&
        (result.quote_request?.fleet_id !== fleetId || !result.quote_request.quote_id)
      )
        throw Error('Check quotes')
      if ('redemption' in result && !result.redemption) throw Error('Check your wallet')
      if (
        'booking_action' in result &&
        result.booking_action?.booking_id !== review.args.booking_id
      )
        throw Error('Check cancellation')
      return result
    },
  }
  return api
}
