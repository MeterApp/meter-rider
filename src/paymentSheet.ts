import type * as Stripe from '@stripe/stripe-react-native'
import { z } from 'zod'
import { origin } from './fleet.ts'
import { Refusal } from './rides.ts'

type SDK = Pick<typeof Stripe, 'initStripe' | 'initPaymentSheet' | 'presentPaymentSheet'>
type App = { identifier: string; merchantId?: string }
const merchant = z.object({
  country: z.string().regex(/^[A-Z]{2}$/),
  display_name: z.string().trim().min(1),
})
const common = {
  stripe_publishable_key: z.string().regex(/^pk_(test|live)_.+/),
  merchant,
}
const customer = z.string().min(1)
const setupSchema = z.object({
  ...common,
  setup_intent_client_secret: z.string().min(1),
  customer_id: customer,
  customer_session_client_secret: customer,
})
const bookingSchema = z.union([
  z.object({ status: z.enum(['paid', 'no_payment_required']) }),
  z.object({
    ...common,
    status: z.string(),
    payment_intent_client_secret: z.string().min(1),
    customer_id: customer.nullable(),
    customer_session_client_secret: customer.nullable(),
  }),
])
const failure = z.object({
  error: z.object({ code: z.string(), display_message: z.string().optional() }),
})

export function isStripeReturn(path: string, identifier: string) {
  return path.split(/[?#]/, 1)[0]?.replace(/\/$/, '') === identifier + '://stripe-redirect'
}

// Stripe's native sheet is shared by all screens. Retire pending requests on sign-out.
export function payments(
  app: App | null,
  platform: string,
  sdk: SDK,
  token: () => Promise<string>,
  transport: typeof fetch = fetch,
) {
  let active: AbortController | undefined
  async function show(booking?: string) {
    if (!app) throw new Refusal('Payment methods aren’t available in preview.')
    if (active) throw new Refusal('Finish the open payment sheet first.')
    const controller = new AbortController()
    active = controller
    const timer = setTimeout(() => controller.abort(), 15000)
    try {
      const path = booking ? 'bookings/' + booking + '/payment' : 'payment-setup'
      const bearer = await token()
      if (controller.signal.aborted) throw Error('Payment interrupted')
      const res = await transport(origin + '/api/rider-app/' + path, {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + bearer },
        signal: controller.signal,
      })
      const body = await res.json().catch(() => null)
      clearTimeout(timer)
      if (!res.ok) {
        const error = failure.safeParse(body).data?.error
        if (error?.code === 'rider_app_only')
          throw new Refusal(
            'This fleet hasn’t enabled in-app payments. Contact the fleet for help.',
          )
        throw new Refusal(error?.display_message || 'Payment isn’t available right now. Try again.')
      }
      const sheet = booking ? bookingSchema.parse(body) : setupSchema.parse(body)
      if (controller.signal.aborted) return 'canceled'
      if (!('merchant' in sheet)) return 'done'
      await sdk.initStripe({
        publishableKey: sheet.stripe_publishable_key,
        merchantIdentifier: app.merchantId,
        urlScheme: app.identifier,
      })
      if (controller.signal.aborted) return 'canceled'
      const setup = 'setup_intent_client_secret' in sheet
      const merchantCountryCode = sheet.merchant.country
      const { error } = await sdk.initPaymentSheet({
        ...(setup
          ? { setupIntentClientSecret: sheet.setup_intent_client_secret }
          : { paymentIntentClientSecret: sheet.payment_intent_client_secret }),
        ...(sheet.customer_id && sheet.customer_session_client_secret
          ? {
              customerId: sheet.customer_id,
              customerSessionClientSecret: sheet.customer_session_client_secret,
            }
          : {}),
        merchantDisplayName: sheet.merchant.display_name,
        returnURL: app.identifier + '://stripe-redirect',
        style: 'alwaysDark',
        ...(platform === 'ios' && app.merchantId ? { applePay: { merchantCountryCode } } : {}),
        ...(platform === 'android'
          ? {
              googlePay: {
                merchantCountryCode,
                // Meter creates wallet SetupIntents on its US platform account.
                ...(setup ? { currencyCode: 'USD' } : {}),
                testEnv: sheet.stripe_publishable_key.startsWith('pk_test_'),
              },
            }
          : {}),
      })
      if (error) throw Error('Payment sheet unavailable')
      if (controller.signal.aborted) return 'canceled'
      const result = await sdk.presentPaymentSheet()
      if (controller.signal.aborted || result.didCancel || result.error?.code === 'Canceled')
        return 'canceled'
      if (result.error) throw Error('Payment sheet failed')
      return 'done'
    } finally {
      clearTimeout(timer)
      active = undefined
    }
  }
  return {
    openWallet: () => show(),
    payBooking: (id: string) => show(z.uuid().parse(id)),
    cancelPending: () => active?.abort(),
  }
}
