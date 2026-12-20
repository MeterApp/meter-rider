import test from 'node:test'
import assert from 'node:assert/strict'
import { payments, isStripeReturn } from '../src/paymentSheet.ts'
import { origin } from '../src/fleet.ts'

const app = { identifier: 'com.example.rider', merchantId: 'merchant.com.example.rider' }
const booking = 'ed7dbed4-b556-436b-a642-0d30b12eff6e'
const setup = {
  merchant: { display_name: 'Harbor Cars', country: 'US' },
  stripe_publishable_key: 'pk_test_example',
  customer_id: 'cus_rider',
  customer_session_client_secret: 'session',
  setup_intent_client_secret: 'setup',
}
function fixture({ config = app, platform = 'ios', body = setup, status = 200, result = {} } = {}) {
  const calls = []
  const sdk = {
    async initStripe(options) {
      calls.push(options)
    },
    async initPaymentSheet(options) {
      calls.push(options)
      return {}
    },
    async presentPaymentSheet() {
      calls.push('present')
      return result
    },
  }
  const api = payments(
    config,
    platform,
    sdk,
    async () => 'rider',
    async (url, init) => {
      calls.push({ url, method: init.method, token: init.headers.Authorization })
      return Response.json(body, { status })
    },
  )
  return { ...api, calls }
}

test('wallet uses the authenticated setup endpoint and native sheet without charging a ride', async () => {
  const { openWallet, calls } = fixture()
  assert.equal(await openWallet(), 'done')
  assert.deepEqual(calls, [
    { url: origin + '/api/rider-app/payment-setup', method: 'POST', token: 'Bearer rider' },
    {
      publishableKey: 'pk_test_example',
      merchantIdentifier: app.merchantId,
      urlScheme: app.identifier,
    },
    {
      setupIntentClientSecret: 'setup',
      customerId: 'cus_rider',
      customerSessionClientSecret: 'session',
      merchantDisplayName: 'Harbor Cars',
      returnURL: app.identifier + '://stripe-redirect',
      style: 'alwaysDark',
      applePay: { merchantCountryCode: 'US' },
    },
    'present',
  ])
})

test('Apple Pay is opt-in and Android setup has a currency and follows Stripe test mode', async () => {
  const ios = fixture({ config: { identifier: app.identifier } })
  await ios.openWallet()
  assert.equal(ios.calls[2].applePay, undefined)
  const android = fixture({ platform: 'android' })
  await android.openWallet()
  assert.deepEqual(android.calls[2].googlePay, {
    merchantCountryCode: 'US',
    currencyCode: 'USD',
    testEnv: true,
  })
  assert.equal(android.calls[2].applePay, undefined)
})

test('preview, unbound clients and invalid sessions cannot open a sheet or a website', async () => {
  const preview = fixture({ config: null })
  await assert.rejects(preview.openWallet(), /preview/)
  assert.equal(preview.calls.length, 0)
  const unbound = fixture({ body: { error: { code: 'rider_app_only' } }, status: 403 })
  await assert.rejects(unbound.openWallet(), /hasn’t enabled/)
  assert.equal(unbound.calls.length, 1)
  const invalid = fixture({ body: { ...setup, stripe_publishable_key: 'invalid' } })
  await assert.rejects(invalid.openWallet())
  assert.equal(invalid.calls.length, 1)
})

test('cancellation, overlap and sign-out do not appear as success', async () => {
  for (const result of [{ didCancel: true }, { error: { code: 'Canceled' } }])
    assert.equal(await fixture({ result }).openWallet(), 'canceled')
  const api = fixture()
  const pending = api.openWallet()
  const duplicate = api.payBooking(booking)
  api.cancelPending()
  await assert.rejects(duplicate, /open payment sheet/)
  await assert.rejects(pending, /interrupted/)
  assert.deepEqual(api.calls, [])
})

test('a booking uses its own intent and already-paid statuses skip Stripe', async () => {
  const api = fixture({
    body: { ...setup, status: 'requires_action', payment_intent_client_secret: 'ride' },
  })
  await api.payBooking(booking)
  assert.equal(api.calls[0].url, origin + '/api/rider-app/bookings/' + booking + '/payment')
  assert.equal(api.calls[2].paymentIntentClientSecret, 'ride')
  assert.equal(api.calls[2].setupIntentClientSecret, undefined)
  for (const status of ['paid', 'no_payment_required']) {
    const paid = fixture({ body: { status } })
    assert.equal(await paid.payBooking(booking), 'done')
    assert.equal(paid.calls.length, 1)
  }
})

test('only the current app’s Stripe callback is consumed', () => {
  assert.ok(isStripeReturn('com.example.rider://stripe-redirect/?result=value', app.identifier))
  for (const url of [
    'com.example.rider://oauth',
    'other://stripe-redirect',
    'com.example.rider://stripe-redirect.example',
  ])
    assert.equal(isStripeReturn(url, app.identifier), false)
})
