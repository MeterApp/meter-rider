// Ordering with one tap is only safe if the rider orders exactly what the
// screen showed. These cover the rules in src/trip.ts that keep it so.
import test from 'node:test'
import assert from 'node:assert/strict'
import { previewTransport } from '../src/preview.ts'
import { rider } from '../src/rides.ts'
import { routeArc, routeRegion } from '../src/route.ts'
import { lapsed, legs, newTrip, nextSlot, plausible, recentPlaces, rideTitle, routeProblem, sameTerms, terms, tripRoute } from '../src/trip.ts'

const kent = { name: '25 Kent Ave', address: '25 Kent Ave, Brooklyn, NY', place_id: null, latitude: 40.7222, longitude: -73.9625 }
const broadway = { name: '1250 Broadway', address: '1250 Broadway, New York, NY', place_id: 'b', latitude: 40.7479, longitude: -73.9883 }
const spots = { pickup: kent, stop: '', dropoff: broadway }

test('search asks where to first, then where from, then moves on', () => {
  assert.equal(nextSlot(newTrip().spots), 'dropoff')
  assert.equal(nextSlot({ ...spots, pickup: '' }), 'pickup')
  assert.equal(nextSlot({ ...spots, pickup: 'ab' }), 'pickup', 'too short to be an address')
  assert.equal(nextSlot(spots), null, 'an empty stop never holds the rider up')
})

test('an empty stop is dropped and a filled one is priced in order', () => {
  const trip = { ...newTrip(), spots, passengers: 2 }
  assert.equal(tripRoute(trip).stops, undefined)
  assert.equal(tripRoute(trip).dropoff, broadway, 'a picked place is priced as its exact point')
  const stop = { ...trip, spots: { ...spots, stop: '390 Wythe Ave' } }
  assert.deepEqual(tripRoute(stop).stops, ['390 Wythe Ave'])
  assert.deepEqual(legs(stop.spots), [kent, '390 Wythe Ave', broadway])
})

test('a route that can\'t be priced says why', () => {
  assert.equal(routeProblem(spots, null), null)
  assert.match(routeProblem({ ...spots, dropoff: '' }, null), /Enter a pickup/)
  assert.match(routeProblem({ ...spots, dropoff: kent.address.toUpperCase() }, null), /same/)
  assert.equal(routeProblem({ ...spots, stop: broadway, dropoff: kent }, null), null, 'a round trip is fine')
  assert.match(routeProblem(spots, new Date(1000), 2000), /passed/)
  assert.equal(routeProblem(spots, new Date(3000), 2000), null)
})

const args = { pickup: kent, dropoff: broadway, passengers: 1, ride_option_id: '0' }
async function review(change = () => {}, input = args) {
  const mock = previewTransport()
  const api = rider('preview', async () => 'test', async (url, init) => {
    const result = await (await mock(url, init)).json()
    if (result.result.structuredContent) change(result.result.structuredContent)
    return Response.json(result)
  })
  return api.prepare(input, false)
}

test('the terms beside the button are Meter\'s, including every note', async () => {
  const plain = terms(await review())
  assert.deepEqual([plain.ride, plain.price, plain.to, plain.payment], ['Standard', '$24.00', broadway.address, 'Preview only'])
  assert.equal(plain.cancellation, false, 'so the screen shows the ride option\'s policy instead')
  const saved = terms(await review(undefined, { ...args, savings: { use_credit: false } }))
  assert.equal(saved.price, '$14.00', 'the button shows what the rider pays after savings')
  const full = terms(await review((data) => {
    data.changes.push({ field: 'cancellation_policy', from: null, to: 'Free for 10 minutes.' })
    data.proposal.notes = [{ text: 'Card is held now.' }, { text: 'Card is held now.' }, { text: 'Pay on Meter.', code: 'meter_checkout' }]
  }))
  assert.deepEqual(full.fine, ['Free for 10 minutes.', 'Card is held now.', 'Pay on Meter.'])
  assert.ok(full.cancellation && full.checkout)
})

test('a renewed proposal needs a new tap when anything the rider read has changed', async () => {
  const shown = terms(await review())
  assert.ok(sameTerms(shown, terms(await review())))
  for (const change of [
    (data) => (data.ride_request.price.display = '$25.00'),
    (data) => (data.changes.find((c) => c.field === 'payment').to = 'Card ending 4242'),
    (data) => (data.proposal.notes = [{ text: 'A hold is placed today.' }]),
    (data) => (data.ride_request.dropoff.address = 'Somewhere else'),
  ])
    assert.ok(!sameTerms(shown, terms(await review(change))))
})

test('a proposal about to lapse is renewed, not sent', async () => {
  const fresh = await review()
  const end = Date.parse(fresh.preview.proposal.expires_at)
  assert.equal(lapsed(fresh, end - 60000), false)
  assert.equal(lapsed(fresh, end - 4000), true)
})

test('an address the phone places in the wrong town is not drawn', () => {
  assert.ok(plausible([kent, broadway], 4600))
  assert.ok(!plausible([kent, { latitude: 34.05, longitude: -118.24 }], 4600))
  assert.ok(plausible([kent, broadway], null), 'nothing to check against')
})

test('recent places are past destinations, once each, without the saved ones', () => {
  const ride = (address) => ({ dropoff: { name: null, address } })
  const rides = [ride('A St, Town'), ride('a st, town'), { dropoff: null }, ride('Home'), ride('B St'), ride('C St'), ride('D St'), ride('E St')]
  assert.deepEqual(recentPlaces(rides, ['home']), ['A St, Town', 'B St', 'C St', 'D St'])
})

test('the map keeps the whole route clear of the back button and the sheet', () => {
  const [width, height, edge] = [393, 306, { top: 72, right: 56, bottom: 62, left: 56 }]
  const newark = { latitude: 40.6895, longitude: -74.1745 }
  for (const points of [[kent, broadway], [kent, newark], [kent, broadway, newark], [kent, kent]]) {
    const line = routeArc(points)
    assert.deepEqual(line[0], points[0])
    assert.ok(Math.abs(line.at(-1).latitude - points.at(-1).latitude) < 1e-9)
    const r = routeRegion(line, width, height, edge)
    for (const p of line) {
      const x = ((p.longitude - r.longitude) / r.longitudeDelta + 0.5) * width
      const y = ((r.latitude - p.latitude) / r.latitudeDelta + 0.5) * height
      assert.ok(x >= edge.left - 0.5 && x <= width - edge.right + 0.5, 'x ' + x)
      assert.ok(y >= edge.top - 0.5 && y <= height - edge.bottom + 0.5, 'y ' + y)
    }
  }
})

test('a ride just ordered says so, and an unknown state never claims anything', () => {
  assert.equal(rideTitle('pending', true, 'Harbor Cars').title, 'Ride requested')
  assert.equal(rideTitle('pending', false, 'Harbor Cars').title, 'Ride reserved')
  assert.match(rideTitle('pending', true, 'Harbor Cars').message, /^Harbor Cars has your request/)
  assert.equal(rideTitle('pending_payment', true, 'Harbor Cars').title, 'Payment needed')
  assert.deepEqual(rideTitle('something_new', true, 'Harbor Cars'), { title: 'Your ride', message: null })
})
