import type { Booking } from './contracts.ts'
import type { Fleet } from './fleet.ts'
export const sample: Fleet = {
  id: 'preview',
  slug: 'preview',
  name: 'Harbor Cars',
  color: null,
  logo: null,
  phone: null,
  rides: ['Standard', 'XL', 'Executive', 'Accessible'].map((name, i) => ({
    name,
    id: String(i),
    capacity: i === 1 ? 6 : 4,
    service_type: 'POINT_TO_POINT',
  })),
}

// Keep sample data local. This transport cannot reach a dispatcher.
export function previewTransport(): typeof fetch {
  const bookings: Booking[] = []
  const place = (value: string | { address?: string; name?: string } = '') =>
    typeof value === 'string'
      ? { address: value, name: null }
      : { address: value.address ?? value.name ?? '', name: value.name ?? null }
  const suggestions = [
    ['Newark Liberty International Airport', '3 Brewster Rd, Newark, NJ 07114'],
    ['JFK Airport Terminal 4', 'Queens, NY 11430'],
    ['25 Kent Ave', 'Brooklyn, NY 11249'],
    ['390 Wythe Ave', 'Brooklyn, NY 11249'],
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
  return async (_, init) => {
    const {
      id,
      params: { name, arguments: a },
    } = JSON.parse(String(init?.body))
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
      data = {
        places: suggestions
          .filter(([title, line]) => (title + ' ' + line).toLowerCase().includes(words.slice(0, 3)))
          .map(([title, line], i) => ({
            name: title,
            address: title + ', ' + line,
            place_id: 'preview-' + i,
            latitude: 40.7,
            longitude: -74,
          })),
      }
    } else if (name === 'list_bookings') data = { items: bookings }
    else if (name === 'get_ride_status' && booking) {
      data = {
        ...booking,
        trip_state: booking.status,
        fleet_name: sample.name,
        stops: [],
        timezone: null,
        is_asap: false,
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
        options: options.filter((o) => o.capacity >= a.passengers),
      }
    else if (name === 'request_ride' || name === 'request_quote') {
      const quote = name === 'request_quote'
      const trip = { fleet_id: sample.id, pickup, dropoff, price: option.price, action_link: null }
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
          payment: 'Preview only',
        }).map(([field, to]) => ({ field, from: null, to })),
        ...(quote
          ? { quote_request: { ...trip, quote_id: booking_id } }
          : { ride_request: { ...trip, booking_id, next_step: a.dry_run ? 'confirm' : 'track' } }),
      }
    } else throw Error('Unknown sample action')
    return new Response(
      JSON.stringify({ jsonrpc: '2.0', id, result: { structuredContent: data, content: [] } }),
      { headers: { 'Content-Type': 'application/json' } },
    )
  }
}
