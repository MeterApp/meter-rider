import { Platform } from 'react-native'
import {
  initPaymentSheet,
  initStripe,
  PaymentSheetError,
  presentPaymentSheet,
} from '@stripe/stripe-react-native'
import { z } from 'zod'
import { accessToken, config } from './auth'
import { origin } from './fleet'
import { Refusal } from './rides'

// Meter's /api/rider-app routes serve only a fleet's own app: the OAuth client
// must be bound to this fleet by Meter. The secrets here open Stripe's sheet;
// the app never holds Meter's secret key.
const merchant = z.object({ country: z.string().length(2), display_name: z.string().min(1) })
const setupSchema = z.object({
  setup_intent_client_secret: z.string(),
  customer_id: z.string(),
  customer_session_client_secret: z.string(),
  stripe_publishable_key: z.string().startsWith('pk_'),
  merchant,
})
const bookingSchema = z.union([
  z.object({ status: z.enum(['paid', 'no_payment_required']) }),
  z.object({
    status: z.string(),
    payment_intent_client_secret: z.string(),
    customer_id: z.string().nullable(),
    customer_session_client_secret: z.string().nullable(),
    stripe_publishable_key: z.string().startsWith('pk_'),
    merchant,
  }),
])
const failure = z.object({
  error: z.object({ code: z.string(), display_message: z.string().optional() }),
})

/** `web`: this app can't take the payment here yet; use Meter's page instead. */
export type Outcome = 'done' | 'canceled' | 'web'

async function post(path: string): Promise<unknown | 'web'> {
  const res = await fetch(origin + '/api/rider-app/' + path, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + (await accessToken()) },
  })
  const body = await res.json().catch(() => null)
  if (res.ok) return body
  const error = failure.safeParse(body).data?.error
  // Not bound to this fleet yet, or the fleet takes no card payments in apps:
  // Meter's page still works.
  if (error?.code === 'rider_app_only' || error?.code === 'payments_unavailable') return 'web'
  throw new Refusal(error?.display_message || 'Payment isn’t available right now. Try again.')
}

async function present(
  sheet: { publishableKey: string; merchant: z.infer<typeof merchant> },
  intent: { setupIntentClientSecret: string } | { paymentIntentClientSecret: string },
  customer: { customerId: string; customerSessionClientSecret: string } | null,
): Promise<Outcome> {
  if (!config) throw Error('Preview')
  await initStripe({
    publishableKey: sheet.publishableKey,
    merchantIdentifier: config.merchantId,
    urlScheme: config.identifier,
  })
  const country = sheet.merchant.country
  const { error } = await initPaymentSheet({
    ...intent,
    ...(customer ?? {}),
    merchantDisplayName: sheet.merchant.display_name,
    returnURL: config.identifier + '://stripe-redirect',
    style: 'alwaysDark',
    ...(Platform.OS === 'ios' && config.merchantId
      ? { applePay: { merchantCountryCode: country } }
      : {}),
    ...(Platform.OS === 'android'
      ? {
          googlePay: {
            merchantCountryCode: country,
            testEnv: sheet.publishableKey.startsWith('pk_test_'),
          },
        }
      : {}),
  })
  if (error) throw new Refusal(error.message || 'Payment isn’t available right now. Try again.')
  const result = await presentPaymentSheet()
  if (!result.error) return 'done'
  if (result.error.code === PaymentSheetError.Canceled) return 'canceled'
  throw new Refusal(result.error.message || 'Payment didn’t go through. Try again.')
}

/** Add or manage cards, Apple Pay and Google Pay in the rider's Meter wallet. */
export async function openWallet(): Promise<Outcome> {
  const body = await post('payment-setup')
  if (body === 'web') return 'web'
  const s = setupSchema.parse(body)
  return present(
    { publishableKey: s.stripe_publishable_key, merchant: s.merchant },
    { setupIntentClientSecret: s.setup_intent_client_secret },
    { customerId: s.customer_id, customerSessionClientSecret: s.customer_session_client_secret },
  )
}

/** Pay for (or authorize the hold on) the rider's own booking with this fleet. */
export async function payBooking(bookingId: string): Promise<Outcome> {
  const id = z.uuid().parse(bookingId)
  const body = await post('bookings/' + id + '/payment')
  if (body === 'web') return 'web'
  const b = bookingSchema.parse(body)
  if (!('payment_intent_client_secret' in b)) return 'done'
  return present(
    { publishableKey: b.stripe_publishable_key, merchant: b.merchant },
    { paymentIntentClientSecret: b.payment_intent_client_secret },
    b.customer_id && b.customer_session_client_secret
      ? { customerId: b.customer_id, customerSessionClientSecret: b.customer_session_client_secret }
      : null,
  )
}
