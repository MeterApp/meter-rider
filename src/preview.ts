import type { Booking, Offer, Savings, Voucher, Wallet } from './contracts.ts'
import type { Fleet } from './fleet.ts'
import { straightKm } from './route.ts'
export const sample: Fleet = {
  id: 'preview',
  slug: 'preview',
  name: 'Harbor Cars',
  color: null,
  logo: null,
  phone: null,
  contact: null,
  availability: 'available',
  update: undefined,
  rides: ['Standard', 'XL', 'Executive', 'Accessible'].map((name, i) => ({
    name,
    id: String(i),
    capacity: i === 1 ? 6 : 4,
    service_type: 'POINT_TO_POINT',
  })),
}

const day = 86400000
const later = (days: number) => new Date(Date.now() + days * day).toISOString()
const usd = (minor: number) => '$' + (minor / 100).toFixed(2)
const percent = (percentage: number, max: number) => ({
  type: 'percentage',
  percentage,
  amount_minor: null,
  max_minor: max,
  currency: 'USD',
})

/** A sample wallet: fleet credit, two offers and an airport voucher. */
function sampleWallet() {
  const wallet: Wallet = {
    fleet_id: sample.id,
    currency: 'USD',
    balance: { promo_minor: 500, credit_minor: 1046, total_minor: 1546 },
    expiring: [{ amount_minor: 500, expires_at: later(15) }],
    use_credit_on_rides: true,
    offers: [
      {
        offer_id: '7d1f0c2e-0000-4000-8000-000000000001',
        code: 'SPRING35',
        label: '35% off any ride',
        source: 'code',
        discount: percent(35, 900),
        min_fare_minor: null,
        new_riders_only: false,
        uses_left: 2,
        expires_at: later(15),
      },
      {
        offer_id: '7d1f0c2e-0000-4000-8000-000000000002',
        code: null,
        label: 'Referral reward',
        source: 'referral_reward',
        discount: { type: 'fixed', percentage: null, amount_minor: 1000, max_minor: null, currency: 'USD' },
        min_fare_minor: null,
        new_riders_only: false,
        uses_left: 1,
        expires_at: later(30),
      },
    ],
    vouchers: [
      {
        voucher_id: '7d1f0c2e-0000-4000-8000-000000000003',
        organization_name: 'Acme Inc.',
        rides_left: 3,
        max_per_ride_minor: 4000,
        currency: 'USD',
        expires_at: later(90),
        rules: {
          areas: [{ label: 'Newark airport' }, { label: 'JFK airport' }],
          area_match: 'pickup_or_dropoff',
          schedule: {
            timezone: 'America/New_York',
            windows: [{ days: [1, 2, 3, 4, 5], start: '05:00', end: '22:00' }],
          },
        },
      },
    ],
    activity: [
      { id: 'a1', at: later(-3), type: 'spent', credit_kind: 'credit', amount_minor: -1240, rides: null, currency: 'USD', reason: 'refund' },
      { id: 'a2', at: later(-8), type: 'issued', credit_kind: 'promo', amount_minor: 500, rides: null, currency: 'USD', reason: 'support' },
      { id: 'a3', at: later(-9), type: 'issued', credit_kind: 'voucher', amount_minor: null, rides: 5, currency: null, reason: 'voucher_code' },
      { id: 'a4', at: later(-15), type: 'refunded', credit_kind: 'credit', amount_minor: 786, rides: null, currency: 'USD', reason: 'refund' },
    ],
  }
  const codes: Record<string, { kind: string; offer?: Offer; voucher?: Voucher } | string> = {
    WEEKEND5: {
      kind: 'offer',
      offer: {
        offer_id: '7d1f0c2e-0000-4000-8000-000000000004',
        code: 'WEEKEND5',
        label: '$5 off weekend rides',
        source: 'code',
        discount: { type: 'fixed', percentage: null, amount_minor: 500, max_minor: null, currency: 'USD' },
        min_fare_minor: 1500,
        new_riders_only: false,
        uses_left: 1,
        expires_at: later(60),
      },
    },
    'HOTEL-GUEST': {
      kind: 'voucher',
      voucher: {
        voucher_id: '7d1f0c2e-0000-4000-8000-000000000005',
        organization_name: 'Harbor Hotel',
        rides_left: 2,
        max_per_ride_minor: 3000,
        currency: 'USD',
        expires_at: later(7),
        rules: { areas: [], area_match: 'pickup_or_dropoff', schedule: null },
      },
    },
    OLDCODE: 'This code ended on Nov 30. Codes can’t be used after they end.',
  }
  /** Savings on one fare, in the order Meter applies them. */
  function apply(fare: number, airport: boolean, picks: Record<string, unknown>): Savings {
    const lines: Savings['lines'] = []
    let left = fare
    const voucher =
      picks.voucher_id === null
        ? undefined
        : wallet.vouchers.find(
            (v) =>
              v.rides_left > 0 &&
              (picks.voucher_id === undefined || picks.voucher_id === v.voucher_id) &&
              (v.rules.areas.length === 0 || airport),
          )
    if (voucher) {
      const amount = Math.min(left, voucher.max_per_ride_minor)
      lines.push({ kind: 'voucher', id: voucher.voucher_id, label: 'Paid by ' + voucher.organization_name, amount_minor: amount })
      left -= amount
    }
    const off = (o: Offer) =>
      o.min_fare_minor && left < o.min_fare_minor
        ? 0
        : Math.min(
            left,
            o.discount.type === 'fixed'
              ? (o.discount.amount_minor ?? 0)
              : Math.min(
                  Math.round((left * (o.discount.percentage ?? 0)) / 100),
                  o.discount.max_minor ?? Infinity,
                ),
          )
    const usable = wallet.offers.filter((o) => o.uses_left !== 0)
    const offer =
      picks.offer_id === null || left === 0
        ? undefined
        : picks.offer_id
          ? usable.find((o) => o.offer_id === picks.offer_id)
          : [...usable].sort((a, b) => off(b) - off(a))[0]
    if (offer && off(offer) > 0) {
      const amount = off(offer)
      lines.push({ kind: 'offer', id: offer.offer_id, label: offer.label, amount_minor: amount })
      left -= amount
    }
    const credit = picks.use_credit ?? wallet.use_credit_on_rides
    if (credit && left > 0 && wallet.balance.total_minor > 0) {
      const amount = Math.min(left, wallet.balance.total_minor)
      lines.push({ kind: 'credit', id: null, label: 'Fleet credit', amount_minor: amount })
      left -= amount
    }
    return {
      currency: 'USD',
      lines,
      total_savings_minor: fare - left,
      amount_charged_minor: left,
      offers_available: usable.length,
      vouchers_available: wallet.vouchers.filter((v) => v.rides_left > 0).length,
      credit_available_minor: wallet.balance.total_minor,
    }
  }
  /** Spends a booked ride's savings, as Meter does at booking. */
  function spend(savings: Savings) {
    for (const line of savings.lines) {
      if (line.kind === 'voucher') {
        const v = wallet.vouchers.find((x) => x.voucher_id === line.id)
        if (v) v.rides_left -= 1
      } else if (line.kind === 'offer') {
        const o = wallet.offers.find((x) => x.offer_id === line.id)
        if (o?.uses_left) o.uses_left -= 1
        wallet.offers = wallet.offers.filter((x) => x.uses_left !== 0)
      } else {
        const promo = Math.min(wallet.balance.promo_minor, line.amount_minor)
        wallet.balance.promo_minor -= promo
        wallet.balance.credit_minor -= line.amount_minor - promo
        wallet.balance.total_minor -= line.amount_minor
        wallet.activity.unshift({
          id: 'a' + Date.now(),
          at: new Date().toISOString(),
          type: 'spent',
          credit_kind: promo ? 'promo' : 'credit',
          amount_minor: -line.amount_minor,
          rides: null,
          currency: 'USD',
          reason: 'promo',
        })
      }
    }
    if (!wallet.balance.promo_minor) wallet.expiring = []
  }
  function redeem(raw: string, commit: boolean) {
    const code = raw.trim().toUpperCase()
    if (code === 'FRIEND8K2M')
      return { kind: 'referral', code, offer: null, voucher: null, referral: referralTerms }
    const found = codes[code]
    if (!found) throw new Error('We couldn’t find that code. Check the spelling and try again.')
    if (typeof found === 'string') throw new Error(found)
    if (commit) {
      const { offer, voucher } = found
      if (offer && !wallet.offers.some((o) => o.offer_id === offer.offer_id)) wallet.offers.push(offer)
      if (voucher && !wallet.vouchers.some((v) => v.voucher_id === voucher.voucher_id))
        wallet.vouchers.push(voucher)
    }
    return { kind: found.kind, code, offer: found.offer ?? null, voucher: found.voucher ?? null, referral: null }
  }
  return { wallet, apply, spend, redeem }
}
const referralTerms = { discount_percentage: 100, amount_off_minor: 1000, max_discount_minor: 1000, currency: 'USD', rides: 1, expiry_days: 30 }
const sampleReferral = {
  fleet_id: sample.id,
  program_on: true,
  code: 'ALEX8K2M',
  link: 'https://www.meterapp.co/preview?referral=ALEX8K2M',
  terms: referralTerms,
  rewards_this_year: 1,
  yearly_reward_limit: 10,
  invites: [
    { status: 'rewarded', blocked_reason: null, signed_up_at: later(-12), first_ride_at: later(-7), rewarded_at: later(-7) },
    { status: 'signed_up', blocked_reason: null, signed_up_at: later(-4), first_ride_at: null, rewarded_at: null },
    { status: 'blocked', blocked_reason: 'shared_card', signed_up_at: later(-20), first_ride_at: later(-18), rewarded_at: null },
  ],
  referred_by: null,
}
const tools = [
  'search_places',
  'estimate_ride',
  'request_ride',
  'request_quote',
  'list_bookings',
  'get_ride_status',
  'cancel_booking',
  'get_wallet',
  'redeem_code',
  'set_wallet_preferences',
  'get_referral',
]

// Keep sample data local. This transport cannot reach a dispatcher.
export function previewTransport(): typeof fetch {
  const bookings: Booking[] = []
  const money = sampleWallet()
  const place = (value: string | { address?: string; name?: string } = '') =>
    typeof value === 'string'
      ? { address: value, name: null }
      : { address: value.address ?? value.name ?? '', name: value.name ?? null }
  // Name, rest of the address, latitude, longitude.
  const suggestions: [string, string, number, number][] = [
    ['Newark Liberty International Airport', '3 Brewster Rd, Newark, NJ 07114', 40.6895, -74.1745],
    ['JFK Airport Terminal 4', 'Queens, NY 11430', 40.6441, -73.7822],
    ['25 Kent Ave', 'Brooklyn, NY 11249', 40.7222, -73.9625],
    ['25 Kent St', 'Brooklyn, NY 11222', 40.7322, -73.9581],
    ['Kith', '25 Kent Ave, Brooklyn, NY 11249', 40.7221, -73.9626],
    ['390 Wythe Ave', 'Brooklyn, NY 11249', 40.7158, -73.9637],
    ['Tacombi', '242 Metropolitan Ave, Brooklyn, NY 11211', 40.7148, -73.9583],
    ['Taco Bell', '809 Grand St, Brooklyn, NY 11211', 40.7117, -73.9402],
    ['Tacombi Bleecker', '255 Bleecker St, New York, NY 10014', 40.7316, -74.0029],
    ['90 Kent Ave', 'Brooklyn, NY 11249', 40.7225, -73.9619],
    ['123 Bedford Ave', 'Brooklyn, NY 11211', 40.7183, -73.9576],
    ['1250 Broadway', 'New York, NY 10001', 40.7479, -73.9883],
    ['350 5th Ave', 'New York, NY 10118', 40.7484, -73.9857],
    ['200 Eastern Pkwy', 'Brooklyn, NY 11238', 40.6712, -73.9636],
  ]
  const options = sample.rides.map((ride, i) => ({
    ride_option_id: ride.id,
    name: ride.name,
    capacity: ride.capacity,
    estimate_id: 'sample',
    recommended: i === 0,
    bookable_here: true,
    price: {
      amount_minor: 2400 + 800 * i,
      currency: 'USD',
      display: '$' + (24 + 8 * i) + '.00',
      mode: 'fixed',
      disclosure: null,
    },
    cancellation_policy: {
      grace_period_seconds: 600,
      fee_minor: 0,
      currency: 'USD',
      summary: 'No cancellation fee in preview.',
    },
  }))
  const reply = (id: unknown, result: unknown) =>
    new Response(JSON.stringify({ jsonrpc: '2.0', id, result }), {
      headers: { 'Content-Type': 'application/json' },
    })
  return async (_, init) => {
    const body = JSON.parse(String(init?.body))
    if (body.method === 'tools/list')
      return reply(body.id, {
        tools: tools.map((name) => ({
          name,
          inputSchema: { type: 'object', properties: name === 'search_places' ? { query: {}, limit: {}, near: {}, area: {} } : {} },
        })),
      })
    const {
      id,
      params: { name, arguments: a },
    } = body
    const pickup = place(a.pickup),
      dropoff = place(a.dropoff)
    const option = options.find((o) => o.ride_option_id === a.ride_option_id) ?? options[0]!
    const booking = bookings.find((b) => b.booking_id === a.booking_id)
    const envelope = {
      applied: !a.dry_run,
      dry_run: a.dry_run,
      proposal: { id: 'preview', expires_at: new Date(Date.now() + 600000).toISOString() },
    }
    let data
    if (name === 'search_places') {
      const words = String(a.query).toLowerCase()
      // Like Meter: centred on the rider when the app sends a position, else
      // on the area the request's network suggests.
      const near = a.near as { latitude: number; longitude: number } | undefined
      data = {
        places: suggestions
          // Every typed word, so "1250 broad" and "broadway 1250" both find 1250 Broadway.
          .filter(([title, line]) =>
            words
              .split(/[\s,]+/)
              .filter(Boolean)
              .every((w) => (title + ' ' + line).toLowerCase().includes(w)),
          )
          .slice(0, Number(a.limit) || 5)
          .map(([title, line, latitude, longitude], i) => ({
            name: title,
            address: title + ', ' + line,
            place_id: 'preview-' + i,
            latitude,
            longitude,
          })),
        ...(a.area ? {
          area: near ? { label: 'Williamsburg', approximate: false } : { label: 'Brooklyn, NY', approximate: true },
        } : {}),
      }
    } else if (name === 'list_bookings') data = { items: bookings }
    else if (name === 'get_ride_status' && booking) {
      data = {
        ...booking,
        trip_state: booking.status,
        fleet_name: sample.name,
        stops: [],
        timezone: null,
        is_asap: Date.parse(booking.scheduled_at) <= Date.now() + 60000,
        price: null,
        driver: null,
        tracking: {
          status: 'not_started',
          pickup_eta: null,
          dropoff_eta: null,
          driver_position: null,
        },
        cancellation:
          booking.status === 'pending'
            ? { can_cancel: true, fee_minor: 0, currency: 'USD', free_until: null }
            : null,
        requires_payment_action: false,
        track_url: null,
        receipt_url: null,
        tip_url: null,
      }
    } else if (name === 'cancel_booking' && booking) {
      if (!a.dry_run) booking.status = 'canceled'
      data = {
        ...envelope,
        changes: [{ field: 'cancellation_fee_unit_amount', from: null, to: 0 }],
        booking_action: a.dry_run
          ? null
          : { booking_id: a.booking_id, outcome: 'cancellation_committed' },
      }
    } else if (name === 'estimate_ride')
      data = {
        fleet_id: sample.id,
        pickup,
        dropoff,
        ...trip(a.pickup, a.dropoff),
        options: options
          .filter((o) => o.capacity >= a.passengers)
          .map((o) =>
            a.savings
              ? { ...o, savings: money.apply(o.price.amount_minor, toAirport(pickup, dropoff), a.savings) }
              : o,
          ),
      }
    else if (name === 'get_wallet') data = money.wallet
    else if (name === 'get_referral') data = sampleReferral
    else if (name === 'set_wallet_preferences') {
      if (!a.dry_run) money.wallet.use_credit_on_rides = a.use_credit_on_rides
      data = {
        ...envelope,
        changes: [{ field: 'use_credit_on_rides', from: !a.use_credit_on_rides, to: a.use_credit_on_rides }],
        wallet_preferences: { fleet_id: sample.id, use_credit_on_rides: a.use_credit_on_rides },
      }
    } else if (name === 'redeem_code') {
      try {
        data = { ...envelope, changes: [], redemption: money.redeem(a.code, !a.dry_run) }
      } catch (error) {
        return reply(id, { isError: true, content: [{ type: 'text', text: (error as Error).message }] })
      }
    }
    else if (name === 'request_ride' || name === 'request_quote') {
      const quote = name === 'request_quote'
      const savings =
        !quote && a.savings
          ? money.apply(option.price.amount_minor, toAirport(pickup, dropoff), a.savings)
          : undefined
      if (savings && !a.dry_run) money.spend(savings)
      const trip = { fleet_id: sample.id, pickup, dropoff, price: option.price, action_link: null, ...(savings ? { savings } : {}) }
      const booking_id = a.dry_run ? null : 'preview-' + bookings.length
      if (booking_id && !quote)
        bookings.unshift({
          booking_id,
          fleet_id: sample.id,
          status: 'pending',
          scheduled_at: a.pickup_time ?? new Date().toISOString(),
          pickup,
          dropoff,
          passenger_count: a.passengers,
          ride_option: {
            name: option.name,
            id: option.ride_option_id,
            capacity: option.capacity,
            type: 'standard',
          },
        })
      data = {
        ...envelope,
        changes: Object.entries({
          pickup: pickup.address,
          dropoff: dropoff.address,
          pickup_time: a.pickup_time ?? 'asap',
          ride_option: option.name,
          passengers: a.passengers,
          price: option.price.display,
          ...(savings?.total_savings_minor ? { amount_charged: usd(savings.amount_charged_minor) } : {}),
          payment: 'Preview only',
        }).map(([field, to]) => ({ field, from: null, to })),
        ...(quote
          ? { quote_request: { ...trip, quote_id: booking_id } }
          : { ride_request: { ...trip, booking_id, next_step: a.dry_run ? 'confirm' : 'track' } }),
      }
    } else throw Error('Unknown sample action')
    return reply(id, { structuredContent: data, content: [] })
  }
}

/** Road distance and time like Meter's: a third longer than a straight line, at city speed. */
function trip(from: unknown, to: unknown) {
  const at = (v: unknown) =>
    v && typeof v === 'object' && 'latitude' in v ? (v as { latitude: number; longitude: number }) : null
  const a = at(from),
    b = at(to)
  if (!a || !b) return { distance_meters: 21400, duration_seconds: 2280 }
  const meters = straightKm(a, b) * 1000 * 1.3
  return { distance_meters: Math.round(meters), duration_seconds: Math.round(meters / 6 + 240) }
}

function toAirport(...places: { address: string; name: string | null }[]) {
  return places.some((p) => /airport|jfk|newark|ewr|lga/i.test(p.address + ' ' + (p.name ?? '')))
}
