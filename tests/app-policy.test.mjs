import test from 'node:test'
import assert from 'node:assert/strict'
import { FleetUnavailable, profile } from '../src/fleet.ts'
import { requiredUpdate } from '../src/update.ts'
import { canReviewBooking, reviewOnce, scheduleReview } from '../src/review.ts'

const id = 'a736420e-cce1-48a7-84a5-d3690d064108'
const identifier = 'com.example.rider'
const app = { identifier, platform: 'ios', version: '1.9.0', build: '10.2' }
const ios = {
  platform: 'ios',
  identifier,
  minimum_version: '1.10.0',
  minimum_build: '10.3',
  app_store_id: '1234567890',
}
const android = { platform: 'android', identifier, minimum_version: '1.10.0' }
const store = 'https://apps.apple.com/app/id1234567890'

test('minimum releases are scoped to the installed app and store', () => {
  assert.equal(requiredUpdate(app, [android, ios]), store)
  assert.equal(
    requiredUpdate({ ...app, platform: 'android' }, [ios, android]),
    'https://play.google.com/store/apps/details?id=com.example.rider',
  )
  assert.equal(requiredUpdate(app, [android]), undefined)
  assert.equal(requiredUpdate({ ...app, identifier: 'org.other.rider' }, [ios]), undefined)
  assert.equal(requiredUpdate(app, undefined), undefined)
  assert.equal(requiredUpdate(app, [{ ...ios, app_store_id: '123?url=evil' }]), undefined)
  assert.equal(requiredUpdate(app, [{ ...ios, minimum_version: 'latest' }]), undefined)
  assert.equal(requiredUpdate({ ...app, version: null }, [ios]), undefined)
})

test('compare version before build, numerically with zero padding', () => {
  const update = (version, build) => requiredUpdate({ ...app, version, build }, [ios])
  assert.equal(update('1.9.99', '9999'), store)
  assert.equal(update('1.10', '10.2'), store)
  assert.equal(update('1.10', '10.3.0'), undefined)
  assert.equal(update('1.10.0', '10.11'), undefined)
  assert.equal(update('1.10.1', '1'), undefined)
  assert.equal(
    requiredUpdate({ ...app, version: '1.10' }, [{ ...ios, minimum_build: undefined }]),
    undefined,
  )
})

const base = {
  fleet_id: id,
  name: 'City Cabs',
  slug: 'city-cabs',
  branding: { primary_color: null },
  icon_url: null,
  ride_catalog: [],
  contact_rules: { contact_phone: '+1 555 1111', dispatch_phone: '555-2222' },
  publish_status: 'public_listed',
}

test('public profile carries the update and distinguishes booking pauses from inactive fleets', async (t) => {
  let serviceability
  t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ profile: { ...base, serviceability }, rider_app_updates: [ios] }),
  )
  const load = () => profile(id, undefined, app)
  const result = await load()
  assert.equal(result.update, store)
  assert.equal(result.availability, undefined)
  assert.equal(result.contact, '+1 555 1111')
  assert.equal(result.phone, '555-2222')
  serviceability = { accepts_bookings: false, paused: false }
  assert.equal((await load()).availability, 'unavailable')
  serviceability.paused = true
  assert.equal((await load()).availability, 'paused')
  serviceability = { accepts_bookings: true }
  assert.equal((await load()).availability, 'available')
  assert.equal((await profile(id)).update, undefined)
})

test('only a confirmed missing or unpublished profile produces a fleet notice', async (t) => {
  t.mock.method(globalThis, 'fetch', async () =>
    Response.json({
      profile: {
        ...base,
        contact_rules: { contact_phone: 'tel:123,#45', dispatch_phone: '555-2222' },
      },
    }),
  )
  assert.equal((await profile(id)).contact, '555-2222')
  fetch.mock.mockImplementation(async () =>
    Response.json({ profile: { ...base, publish_status: 'hidden_unavailable' } }),
  )
  await assert.rejects(profile(id, undefined, app), FleetUnavailable)
  for (const [status, code, unavailable] of [
    [404, 'unpublished', true],
    [404, 'rider_fleet_profile_not_found', true],
    [404, 'unrecognized', false],
    [503, 'unpublished', false],
  ]) {
    fetch.mock.mockImplementation(async () => Response.json({ error: { code } }, { status }))
    await assert.rejects(
      profile(id, undefined, app),
      (e) => e instanceof FleetUnavailable === unavailable,
    )
  }
})

test('only one native review attempt even across concurrent calls and relaunches', async () => {
  let saved = false
  let requests = 0
  const store = {
    requested: async () => saved,
    available: async () => true,
    remember: async () => {
      saved = true
    },
    request: async () => {
      assert.ok(saved)
      requests++
    },
  }
  const ask = reviewOnce(store)
  await Promise.all([ask(() => true), ask(() => true)])
  await reviewOnce(store)(() => true)
  assert.equal(requests, 1)
})

test('unavailable store or leaving the confirmation screen suppresses the prompt', async () => {
  let visible = true
  const store = {
    requested: async () => false,
    available: async () => false,
    remember: () => assert.fail('should not count a skipped review'),
    request: () => assert.fail('should not ask'),
  }
  await reviewOnce(store)(() => visible)
  store.available = async () => {
    visible = false
    return true
  }
  await reviewOnce(store)(() => visible)
})

test('review waits for three uninterrupted seconds on the booking confirmation', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const request = t.mock.fn()
  const leave = scheduleReview(request)
  t.mock.timers.tick(2999)
  leave()
  t.mock.timers.tick(1)
  assert.equal(request.mock.callCount(), 0)
  const cancel = scheduleReview(request)
  t.mock.timers.tick(3000)
  assert.equal(request.mock.callCount(), 1)
  const stillVisible = request.mock.calls[0].arguments[0]
  assert.ok(stillVisible())
  cancel()
  assert.ok(!stillVisible())
})

test('only a newly ordered ride with a confirmed non-payment state can ask for a review', () => {
  for (const state of ['pending', 'dispatching', 'assigned', 'confirmed', 'arriving']) {
    assert.equal(canReviewBooking(true, state, false), true)
    assert.equal(canReviewBooking(undefined, state, false), false, 'opened from Activity')
    assert.equal(canReviewBooking(false, state, false), false, 'left checkout unfinished')
    assert.equal(canReviewBooking(true, state, true), false, 'payment action pending')
    assert.equal(canReviewBooking(true, state, undefined), false, 'status still loading')
  }
  for (const state of ['canceled', 'completed', 'pending_payment', 'payment_required', 'unknown']) {
    assert.equal(canReviewBooking(true, state, false), false)
  }
})
