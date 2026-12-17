import test from 'node:test'
import assert from 'node:assert/strict'
import { previewTransport } from '../src/preview.ts'
import { rider } from '../src/rides.ts'
import { link, lookup, registration, profile, resource, tint } from '../src/fleet.ts'

const route = { pickup: '25 Kent Ave, Brooklyn', dropoff: 'Newark airport', passengers: 2 }
const selection = { ...route, ride_option_id: '0' }
function fixture(change = () => {}) {
  const requests = []
  const mock = previewTransport()
  const api = rider(
    'preview',
    async () => 'test',
    async (url, init) => {
      assert.equal(url, resource)
      assert.equal(init.headers.Authorization, 'Bearer test')
      const { params } = JSON.parse(init.body)
      requests.push(params)
      const result = await (await mock(url, init)).json()
      change(params, result.result.structuredContent)
      return Response.json(result)
    },
  )
  return { api, requests }
}

test('public key resolves to the immutable ID, callbacks use a public client', async (t) => {
  const id = 'a736420e-cce1-48a7-84a5-d3690d064108'
  const alias = 'rider_pk_8ac83b93-91fe-4f17-bc0c-3080f1f08490'
  assert.equal(lookup(alias), alias)
  assert.throws(() => lookup('rider_' + id))
  for (const bad of ['rider_admin', '..', '../book', 'https://evil.test', 'a?x'])
    assert.throws(() => lookup(bad))
  const body = registration('Example', 'example', 'com.example.rider')
  assert.equal(body.token_endpoint_auth_method, 'none')
  assert.deepEqual(body.redirect_uris, ['com.example.rider://oauth'])
  assert.throws(() => registration('Example', 'example', 'https://attacker.test'))
  t.mock.method(globalThis, 'fetch', async () =>
    Response.json({
      profile: {
        fleet_id: id,
        name: 'Example',
        slug: 'example',
        branding: { primary_color: 'not a color' },
        icon_url: 'http://unsafe.test',
        ride_catalog: [],
        contact_rules: { contact_phone: null, dispatch_phone: null },
        publish_status: 'public_listed',
      },
    }),
  )
  const fleet = await profile(alias)
  assert.equal(fleet.id, id)
  assert.ok(fetch.mock.calls[0].arguments[0].endsWith('/' + alias + '/profile'))
  assert.equal(fleet.logo, null)
  assert.equal(fleet.color, '#000000')
  await assert.rejects(profile('other'))
  await assert.rejects(profile('8ac83b93-91fe-4f17-bc0c-3080f1f08490'))
  fetch.mock.mockImplementation(async () => new Response(null, { status: 404 }))
  await assert.rejects(profile(alias), /latest setup key/)
})

test('hosted checkout accepts only trusted Meter destinations', () => {
  const page = 'https://www.meterapp.co/example/booking/checkout/123?via=agent'
  assert.equal(link(page), page)
  for (const bad of [
    'https://www.meterapp.co.fake.invalid',
    'http://www.meterapp.co',
    'https://user@www.meterapp.co',
    'file:///tmp',
    'https://www.meterapp.co:444',
  ])
    assert.throws(() => link(bad))
})

test('prices, explicit review, single submission, activity, status and cancellation', async () => {
  const { api, requests } = fixture()
  assert.equal((await api.prices(route)).options.length, 4)
  const review = await api.prepare({ ...selection, notes: 'Lobby', promo_code: 'EXAMPLE' }, false)
  assert.equal((await api.activity()).length, 0)
  assert.equal(requests[1].arguments.dry_run, true)
  await assert.rejects(api.confirm({ ...review }))
  const [first, duplicate] = await Promise.allSettled([api.confirm(review), api.confirm(review)])
  assert.equal(first.status, 'fulfilled')
  assert.equal(duplicate.status, 'rejected')
  const writes = requests.filter((r) => r.arguments.dry_run === false)
  assert.equal(writes.length, 1)
  assert.deepEqual(writes[0].arguments, {
    ...requests[1].arguments,
    dry_run: false,
    proposal_id: review.preview.proposal.id,
  })
  const [booking] = await api.activity()
  const id = booking.booking_id
  assert.equal((await api.status(id)).trip_state, 'pending')
  const cancel = await api.cancel(id)
  assert.equal((await api.status(id)).trip_state, 'pending')
  await api.confirm(cancel)
  assert.equal((await api.status(id)).trip_state, 'canceled')
})

test('expired and missing proposals never submit', async () => {
  for (const expiry of [null, '2020-01-01T00:00:00Z']) {
    const { api, requests } = fixture((_, data) => {
      if (expiry) data.proposal.expires_at = expiry
      else data.proposal = null
    })
    await assert.rejects(async () => api.confirm(await api.prepare(selection, false)))
    assert.equal(requests.length, 1)
  }
})

test('reject mismatched fleet and filter other fleets from history before details or cancellation', async () => {
  const { api, requests } = fixture((p, data) => {
    if (p.name === 'estimate_ride') data.fleet_id = 'stranger'
    if (data.items) data.items.forEach((item) => (item.fleet_id = 'stranger'))
  })
  await assert.rejects(api.prices({ ...route, fleet_id: 'stranger' }))
  assert.equal(requests[0].arguments.fleet_id, 'preview')
  await api.confirm(await api.prepare(selection, false))
  assert.deepEqual(await api.activity(), [])
  assert.equal(requests.at(-1).arguments.scope, 'rider')
  assert.throws(() => api.cancel('preview-0'))
  await assert.rejects(api.status('preview-0'))
})

test('a quote never creates a ride or forwards a promo code', async () => {
  const { api, requests } = fixture()
  const preview = await api.prepare({ ...selection, promo_code: 'X', notes: 'Two bags' }, true)
  assert.equal(requests[0].arguments.special_request, 'Two bags')
  assert.equal(requests[0].arguments.promo_code, undefined)
  assert.equal(requests[0].arguments.follow_up, true)
  await api.confirm(preview)
  assert.deepEqual(await api.activity(), [])
})

test('a hosted checkout is a draft, and a missing checkout link fails closed', async () => {
  for (const valid of [true, false]) {
    const { api } = fixture((p, data) => {
      if (!p.arguments.dry_run)
        Object.assign(data.ride_request, {
          next_step: 'send_checkout_link',
          booking_id: null,
          action_link: valid ? { label: 'Pay', url: 'https://www.meterapp.co/pay' } : null,
        })
    })
    const review = await api.prepare(selection, false)
    if (!valid) await assert.rejects(api.confirm(review))
    else assert.equal((await api.confirm(review)).ride_request.booking_id, null)
  }
})

test('offer hosted quotes until the signed-in rider has the native action', async () => {
  for (const available of [true, false]) {
    const api = rider(
      'preview',
      async () => 'test',
      async (_, init) => {
        const request = JSON.parse(init.body)
        assert.equal(request.method, 'tools/list')
        return Response.json({
          jsonrpc: '2.0',
          id: request.id,
          result: { tools: available ? [{ name: 'request_quote' }] : [] },
        })
      },
    )
    assert.equal(await api.supportsQuotes(), available)
  }
})

test('brand tint stays legible on light backgrounds', () => {
  assert.equal(tint('#ffffff'), '#000000')
  assert.equal(tint('#081a62'), '#081a62')
  assert.equal(tint(null), '#000000')
})
