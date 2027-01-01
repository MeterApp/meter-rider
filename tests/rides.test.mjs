import test from 'node:test'
import assert from 'node:assert/strict'
import { previewTransport } from '../src/preview.ts'
import { distance, narrowPlaces, PaymentMethodRequired, Refusal, rider, SEARCHES_PER_MINUTE } from '../src/rides.ts'
import { link, lookup, registration, profile, resource } from '../src/fleet.ts'
import { scrub } from '../src/scrub.ts'
import { duration, length, routeShape, tripLabel } from '../src/route.ts'
import { activityRow, offerTerms, voucherTerms } from '../src/savings.ts'
import { accent, brandFill, contrast, onAccent, palettes } from '../src/theme.ts'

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
  assert.equal(fleet.color, null, 'an invalid brand color falls back to the monochrome theme')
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

test('a ride can be opened as soon as it is ordered, before history is read', async () => {
  const { api } = fixture()
  const { ride_request } = await api.confirm(await api.prepare(selection, false))
  assert.equal((await api.status(ride_request.booking_id)).trip_state, 'pending')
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

test('fleet accent reads on light and dark surfaces and picks a legible label', () => {
  for (const scheme of ['light', 'dark']) {
    const colors = palettes[scheme]
    for (const brand of ['#a76900', '#081a62', '#000000', '#ff0000', '#ffffff', '#30d158', '#f5b700']) {
      const tint = accent(brand, scheme)
      assert.ok(contrast(tint, colors.raised) >= 4.5, scheme + ' ' + brand + ' -> ' + tint)
      assert.ok(contrast(tint, onAccent(tint)) >= 4.5, scheme + ' ' + brand + ' label')
      const fill = brandFill(brand, scheme)
      assert.ok(contrast(fill, colors.background) >= 3, scheme + ' ' + brand + ' fill')
      assert.ok(contrast(fill, onAccent(fill)) >= 4.5, scheme + ' ' + brand + ' fill label')
    }
  }
  assert.equal(brandFill('#a76900'), '#a76900', 'a brand that stands out keeps its exact fill')
  assert.notEqual(accent('#a76900'), '#a76900', 'but is lightened for text')
  assert.equal(brandFill('#081a62', 'light'), '#081a62', 'a dark brand keeps its exact fill in light mode')
  assert.equal(accent(null), '#FFFFFF')
  assert.equal(accent('red'), '#FFFFFF')
  assert.equal(accent(null, 'light'), '#000000')
})

test('picked places are priced as exact points and search fails quietly', async () => {
  const calls = []
  const api = rider('preview', async () => 'token', async (_, init) => {
    const request = JSON.parse(init.body)
    calls.push(request.params)
    if (request.params.name === 'search_places')
      return Response.json({ jsonrpc: '2.0', id: request.id, result: { isError: true, structuredContent: { code: 'rate_limited', retry_after_seconds: 15 } } })
    return previewTransport()(_, init)
  })
  const none = { places: [], area: null, unavailable: true }
  assert.deepEqual(await api.places('Newark airport'), none)
  assert.deepEqual(await api.places('Newark airport again'), none, 'paused after a refusal')
  assert.equal(calls.filter((c) => c.name === 'search_places').length, 1)
  const place = { name: 'EWR', address: 'EWR, Newark, NJ', place_id: 'p1', latitude: 40.69, longitude: -74.17 }
  await api.prices({ pickup: '25 Kent Ave, Brooklyn', dropoff: place, passengers: 1 })
  const estimate = calls.find((c) => c.name === 'estimate_ride').arguments
  assert.deepEqual(estimate.dropoff, { name: 'EWR', address: 'EWR, Newark, NJ', place_id: 'p1', latitude: 40.69, longitude: -74.17 })
  assert.equal(estimate.pickup, '25 Kent Ave, Brooklyn')
})

test('search starts at the rider when the server takes a position, and says where it looked', async () => {
  const here = { latitude: 40.7222, longitude: -73.9625 }
  const { api, requests } = fixture()
  const near = await api.places('tac', here)
  assert.equal(near.area, null, 'the device already provides the area for a precise location')
  assert.deepEqual(requests.find((r) => r.name === 'search_places').arguments.near, here)
  const anywhere = await api.places('Kent')
  const searches = requests.filter((r) => r.name === 'search_places')
  assert.deepEqual(searches[1].arguments, { query: 'Kent', limit: 5, area: true })
  assert.deepEqual(anywhere.area, { label: 'Brooklyn, NY', approximate: true }, 'without a position Meter guesses from the network')
  assert.equal((await api.places('ke')).places.length, 0, 'two letters are too little to search')

  const calls = []
  const mock = previewTransport()
  const older = rider('preview', async () => 'test', async (url, init) => {
    const body = JSON.parse(init.body)
    calls.push(body)
    if (body.method === 'tools/list')
      return Response.json({ jsonrpc: '2.0', id: body.id, result: { tools: [{ name: 'search_places', inputSchema: { type: 'object', properties: { query: {} } } }] } })
    return mock(url, init)
  })
  assert.ok((await older.places('Kent', here)).places.length > 0)
  const sent = calls.find((c) => c.params?.name === 'search_places').params.arguments
  assert.deepEqual(sent, { query: 'Kent', limit: 5 }, 'older servers refuse unknown arguments')
  assert.equal((await older.places('Kent')).area, null)
  assert.deepEqual(calls.at(-1).params.arguments, { query: 'Kent', limit: 5 })
})

test('a Brooklyn prefix reaches search_places intact and the chosen point reaches pricing', async () => {
  const { api, requests } = fixture()
  const here = { latitude: 40.72, longitude: -73.955 }
  const { places } = await api.places('390 wyt', here)
  assert.deepEqual(requests.find((r) => r.name === 'search_places').arguments,
    { query: '390 wyt', limit: 5, near: here })
  const [wythe] = places
  assert.equal(wythe.name, '390 Wythe Ave')
  await api.prices({ ...route, dropoff: wythe })
  assert.deepEqual(requests.find((r) => r.name === 'estimate_ride').arguments.dropoff, wythe)
})

test('typing a street address finds it and never trips Meter\'s search limit', async () => {
  const { api, requests } = fixture()
  const address = '1250 Broadway, New York'
  const first = await api.places('125')
  for (let n = 4; n <= address.length; n++) await api.places(address.slice(0, n))
  const sent = requests.filter((r) => r.name === 'search_places').length
  assert.equal(sent, SEARCHES_PER_MINUTE, 'stays under the 10 a minute Meter allows')
  assert.ok(SEARCHES_PER_MINUTE < 10)
  assert.equal(narrowPlaces('125', first.places, address)[0]?.name, '1250 Broadway')
  assert.deepEqual(narrowPlaces('125', first.places, '1250 Broadway, London'), [])
  assert.deepEqual(narrowPlaces('125', first.places, 'JFK'), [])
  assert.deepEqual((await api.places('JFK')).places, [], 'never substitute another field’s results')
  assert.equal(requests.filter((r) => r.name === 'search_places').length, sent, 'no new search within the minute')
  assert.equal((await api.places('1250 broad')).unavailable, true)
})

test('distances read in the rider\'s units', () => {
  const a = { latitude: 40.7222, longitude: -73.9625 }
  const b = { latitude: 40.7316, longitude: -74.0029 }
  assert.equal(distance(a, b, 'en-US').label, '2.2 mi')
  assert.equal(distance(a, b, 'de-DE').label, '3.6 km')
  assert.equal(distance(a, a, 'en-GB').label, '<0.1 mi')
})

test('a refusal shows Meter\'s rider message without the hint for AI agents', async () => {
  const api = rider('preview', async () => 'token', async (_, init) => {
    const request = JSON.parse(init.body)
    if (request.params.name === 'estimate_ride')
      return Response.json({
        jsonrpc: '2.0',
        id: request.id,
        result: {
          isError: true,
          content: [{ type: 'text', text: 'No route could be found.\n\nNext: Fix the arguments and retry once.' }],
        },
      })
    return previewTransport()(_, init)
  })
  await assert.rejects(api.prices(route), (error) => error instanceof Refusal && error.message === 'No route could be found.')
})

test('crash reports keep the stack and drop anything a rider typed', () => {
  const event = scrub(
    {
      event_id: 'e1',
      level: 'fatal',
      release: 'co.example.rider@1.0+3',
      message: '25 Kent Ave',
      user: { id: 'rider-1', ip_address: '1.2.3.4' },
      request: { url: 'https://example.test?phone=1' },
      breadcrumbs: [{ message: 'typed 25 Kent Ave' }],
      extra: { pickup: '25 Kent Ave' },
      tags: { fleet_id: 'fleet-1' },
      contexts: { os: { name: 'iOS' }, profile: { phone: '+1' } },
      exception: { values: [{ type: 'TypeError', value: 'Cannot read 25 Kent Ave', stacktrace: { frames: [{ function: 'prices' }] } }] },
    },
    'ios',
  )
  const text = JSON.stringify(event)
  for (const leak of ['Kent', 'rider-1', '1.2.3.4', 'phone']) assert.ok(!text.includes(leak), leak)
  assert.equal(event.exception.values[0].type, 'TypeError')
  assert.equal(event.exception.values[0].stacktrace.frames[0].function, 'prices')
  assert.equal(event.tags.fleet_id, 'fleet-1')
  assert.deepEqual(Object.keys(event.contexts), ['os'])
  assert.equal(scrub({ message: 'console noise' }, 'ios'), null, 'plain messages are never sent')
})

test('prices still load when Meter adds fields this build does not know', async () => {
  const { api } = fixture((params, data) => {
    if (params.name !== 'estimate_ride') return
    for (const o of data.options) Object.assign(o, { savings: null, added_later: { any: 1 } })
  })
  const estimate = await api.prices(route)
  assert.equal(estimate.options.length, 4)
  assert.equal(estimate.options[0].savings, null)
  assert.ok(!('added_later' in estimate.options[0]))
})

test('wallet savings are sent only to a server that lists the wallet tools', async () => {
  const calls = []
  const mock = previewTransport()
  const api = rider('preview', async () => 'test', async (url, init) => {
    const body = JSON.parse(init.body)
    calls.push(body)
    if (body.method === 'tools/list')
      return Response.json({ jsonrpc: '2.0', id: body.id, result: { tools: [{ name: 'estimate_ride' }] } })
    return mock(url, init)
  })
  assert.equal(await api.wallet(), null)
  assert.equal(await api.referral(), null)
  const estimate = await api.prices(route, {})
  assert.equal(estimate.options[0].savings, undefined)
  await api.prepare({ ...selection, savings: {} }, false)
  const sent = calls.filter((c) => c.method === 'tools/call').map((c) => c.params.arguments)
  assert.ok(sent.every((a) => !('savings' in a)), 'an older server refuses unknown arguments')
  assert.equal(calls.filter((c) => c.method === 'tools/list').length, 1, 'the tool list is fetched once')
})

test('savings price each ride, book with the same picks and spend the wallet once', async () => {
  const { api, requests } = fixture()
  const before = await api.wallet()
  assert.equal(before.balance.total_minor, 1546)
  const airport = { ...route, dropoff: 'Newark Liberty International Airport' }
  const priced = await api.prices(airport, {})
  const standard = priced.options[0]
  assert.deepEqual(
    standard.savings.lines.map((l) => l.kind),
    ['voucher'],
    'a matching voucher pays first and here covers the whole fare',
  )
  assert.equal(standard.savings.amount_charged_minor, 0)
  const picks = { voucher_id: null }
  const personal = (await api.prices(airport, picks)).options[0].savings
  assert.deepEqual(personal.lines.map((l) => l.kind), ['offer', 'credit'])
  assert.equal(personal.total_savings_minor, personal.lines.reduce((sum, l) => sum + l.amount_minor, 0))
  const review = await api.prepare({ ...selection, ...airport, savings: picks }, false)
  assert.deepEqual(requests.at(-1).arguments.savings, picks)
  assert.equal(review.preview.ride_request.savings.amount_charged_minor, personal.amount_charged_minor)
  await api.confirm(review)
  const after = await api.wallet()
  assert.equal(after.balance.total_minor, before.balance.total_minor - personal.lines.at(-1).amount_minor)
  const quote = await api.prepare({ ...selection, savings: {} }, true)
  assert.ok(!('savings' in quote.args), 'a quote never carries savings')
})

test('codes are previewed before they are added, and refusals read as rider messages', async () => {
  const { api, requests } = fixture()
  const review = await api.redeem(' weekend5 ')
  assert.equal(requests.at(-1).arguments.dry_run, true)
  assert.equal(requests.at(-1).arguments.code, 'weekend5')
  assert.ok(!(await api.wallet()).offers.some((o) => o.code === 'WEEKEND5'), 'a preview adds nothing')
  await api.confirm(review)
  assert.ok((await api.wallet()).offers.some((o) => o.code === 'WEEKEND5'))
  await assert.rejects(api.redeem('OLDCODE'), (error) => error instanceof Refusal && /ended/.test(error.message))
  await api.useCredit(false)
  assert.equal((await api.wallet()).use_credit_on_rides, false)
  const off = (await api.prices(route, {})).options[0].savings
  assert.ok(!off.lines.some((l) => l.kind === 'credit'), 'the preference turns credit off')
})

test('offers, vouchers and activity read as plain terms', async () => {
  const { api } = fixture()
  const wallet = await api.wallet()
  assert.match(offerTerms(wallet.offers[0]), /^2 left · up to \$9\.00 off · use by /)
  const [first, where] = voucherTerms(wallet.vouchers[0]).split('\n')
  assert.equal(first, '3 rides left · up to $40.00 a ride')
  assert.equal(where, 'Newark airport, JFK airport · Mon–Fri 05:00–22:00')
  const rows = wallet.activity.map((a) => activityRow(a, 'Harbor Cars'))
  assert.deepEqual(rows.map((r) => r.amount), ['−$12.40', '+$5.00', '+5 rides', '+$7.86'])
  assert.equal(rows[1].title, 'Support credit from Harbor Cars')
  assert.equal(rows[2].title, 'Voucher added')
})

test('editing aborts in-flight search without disabling subsequent searches', async () => {
  const preview = previewTransport()
  const started = Promise.withResolvers()
  const api = rider('preview', async () => 'token', async (url, init) => {
    const query = JSON.parse(init.body).params.arguments?.query
    if (query === 'offline') throw Error('offline')
    if (query !== 'Newark') return preview(url, init)
    started.resolve(init.signal)
    return new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(Error('cancel'))))
  })
  const controller = new AbortController()
  const pending = api.places('Newark', null, controller.signal)
  const transport = await started.promise
  controller.abort()
  assert.equal(transport.aborted, true)
  assert.deepEqual((await pending).places, [])
  assert.equal((await api.places('offline')).unavailable, true)
  assert.equal((await api.places('JFK')).places[0].name, 'JFK Airport Terminal 4')
})

test('a missing card is actionable during review and never triggers a booking', async () => {
  const requests = []
  const api = rider('preview', async () => 'token', async (_, init) => {
    const request = JSON.parse(init.body)
    requests.push(request.params)
    return Response.json({
      jsonrpc: '2.0', id: request.id,
      result: { isError: true, structuredContent: { reason: 'payment_method_required' } },
    })
  })
  await assert.rejects(api.prepare(selection, false), PaymentMethodRequired)
  assert.equal(requests.length, 1)
  assert.equal(requests[0].arguments.dry_run, true)
})

test('the route map keeps every stop inside the card and joins them in order', () => {
  const kent = { latitude: 40.7222, longitude: -73.9625 }
  const bleecker = { latitude: 40.7316, longitude: -74.0029 }
  const stop = { latitude: 40.7183, longitude: -73.9576 }
  const { stops, pieces } = routeShape([kent, stop, bleecker], 358, 240, 36)
  assert.equal(stops.length, 3)
  for (const p of stops) assert.ok(p.x >= 35.9 && p.x <= 322.1 && p.y >= 35.9 && p.y <= 204.1, 'inside the padding')
  assert.ok(stops[0].x > stops[2].x, 'east is right: Kent Ave sits right of Bleecker St')
  assert.ok(stops[2].y < stops[0].y, 'north is up')
  const first = pieces[0], end = pieces[pieces.length - 1]
  assert.ok(Math.hypot(first.x - stops[0].x, first.y - stops[0].y) < 20, 'the line starts at pickup')
  assert.ok(Math.hypot(end.x - stops[2].x, end.y - stops[2].y) < 20, 'and ends at drop-off')
  const hop = routeShape([kent, { latitude: 40.7223, longitude: -73.9625 }], 358, 240, 36).stops
  assert.ok(Math.hypot(hop[0].x - hop[1].x, hop[0].y - hop[1].y) < 40, 'a short hop is not blown up to fill the card')
  assert.deepEqual(routeShape([kent], 358, 240), { stops: [], pieces: [] })
})

test('trip time and distance read in the rider\'s units', () => {
  assert.equal(tripLabel({ duration_seconds: 1080, distance_meters: 5311 }, 'en-US'), '18 min · 3.3 mi')
  assert.equal(tripLabel({ duration_seconds: 3900, distance_meters: 5311 }, 'de-DE'), '1 hr 5 min · 5.3 km')
  assert.equal(tripLabel({ duration_seconds: null, distance_meters: 5311 }, 'en-GB'), '3.3 mi')
  assert.equal(tripLabel({}), null)
  assert.equal(duration(7200), '2 hr')
  assert.equal(length(40, 'en-US'), '<0.1 mi')
})

test('prices carry Meter\'s trip time and distance', async () => {
  const { api } = fixture()
  const kent = { name: '25 Kent Ave', address: '25 Kent Ave, Brooklyn', place_id: 'a', latitude: 40.7222, longitude: -73.9625 }
  const bleecker = { name: 'Tacombi Bleecker', address: '255 Bleecker St', place_id: 'b', latitude: 40.7316, longitude: -74.0029 }
  const estimate = await api.prices({ pickup: kent, dropoff: bleecker, passengers: 1 })
  assert.ok(estimate.distance_meters > 3000 && estimate.duration_seconds > 0)
  assert.match(tripLabel(estimate, 'en-US'), /^\d+ min · \d\.\d mi$/)
})
