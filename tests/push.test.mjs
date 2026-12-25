import test from 'node:test'
import assert from 'node:assert/strict'
import { origin } from '../src/fleet.ts'
import { destination, previewPush, pushApi, sentWith } from '../src/push.ts'

const id = 'ed7dbed4-b556-436b-a642-0d30b12eff6e'
const saved = { trip_updates: true, offers: false, offers_per_week: 2, offers_answered: false }
function fixture(body = saved, status = 200) {
  const calls = []
  const api = pushApi(
    async () => 'rider',
    async (url, init) => {
      calls.push({ url, method: init.method, token: init.headers.Authorization, body: init.body && JSON.parse(init.body) })
      return Response.json(body, { status })
    },
  )
  return { api, calls }
}

test('settings are read, saved and forgotten as the signed-in rider', async () => {
  const { api, calls } = fixture()
  const url = origin + '/api/rider-app/push'
  const device = { token: 'phone', platform: 'ios', permission: 'granted' }
  assert.deepEqual(await api.load(), saved)
  await api.save({ offers: true, device })
  await api.forget('phone')
  assert.deepEqual(calls, [
    { url, method: 'GET', token: 'Bearer rider', body: undefined },
    { url, method: 'PUT', token: 'Bearer rider', body: { offers: true, device } },
    { url, method: 'DELETE', token: 'Bearer rider', body: { token: 'phone' } },
  ])
})

test('a tapped offer returns the trip to fill in, and a bad id is never sent', async () => {
  const dropoff = { name: 'Stadium', address: '1 Center Ct', place_id: null, latitude: 45.5, longitude: -122.6 }
  const { api, calls } = fixture({ title: 'Game night', ended: false, dropoff, promo_code: 'GAME' })
  assert.deepEqual(await api.openOffer(id), { ended: false, dropoff, promo_code: 'GAME' })
  assert.equal(calls[0].url, origin + '/api/rider-app/push/offers/' + id + '/open')
  await assert.rejects(api.openOffer('../payment-setup'))
  assert.equal(calls.length, 1)
})

test('a failed save is an error, not a silent change', async () => {
  const { api } = fixture({ error: { code: 'push_settings_failed' } }, 500)
  await assert.rejects(api.save({ offers: true }))
})

test('a tap opens a ride or an offer, and ignores anything else', () => {
  assert.deepEqual(destination({ type: 'fleet_offer', offerId: id }), { offer: id })
  assert.deepEqual(destination({ type: 'dispatch_driver_arrived', scheduledRideId: id }), { ride: id })
  for (const data of [null, {}, { type: 'fleet_offer' }, { scheduledRideId: 'https://example.com' }, { offerId: id }])
    assert.equal(destination(data), null)
})

test('a tap is read the same from an iPhone and an Android notification', () => {
  const data = { type: 'fleet_offer', offerId: id }
  const iphone = { content: { data: null }, trigger: { type: 'push', payload: { aps: { alert: 'Hi' }, ...data } } }
  const android = { content: { data }, trigger: { type: 'push', remoteMessage: {} } }
  assert.deepEqual(destination(sentWith(iphone)), { offer: id })
  assert.deepEqual(destination(sentWith(android)), { offer: id })
  assert.equal(destination(sentWith({ content: {}, trigger: null })), null)
})

test('offers stay off in the preview until the rider turns them on', async () => {
  const api = previewPush()
  assert.equal((await api.load()).offers, false)
  const next = await api.save({ offers: true })
  assert.deepEqual([next.offers, next.offers_per_week, next.offers_answered], [true, 2, true])
})
