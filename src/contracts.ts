import { z } from 'zod'
import {
  ridePlaceSchema,
  ridePriceSchema,
  rideOptionEstimateSchema,
  rideStatusSchema,
  bookingSchema,
} from '@meterapp/meter-sdk/dto'

// Project just the fields displayed on the phone. New public API fields can
// ship before the next npm release of the SDK.
const text = z.string()
const minor = z.number().int()
const place = ridePlaceSchema

// Wallet savings on one ride: voucher, then one offer, then fleet credit.
export const savings = z.object({
  currency: text,
  lines: z.array(z.object({ kind: text, id: text.nullable(), label: text, amount_minor: minor })),
  total_savings_minor: minor,
  amount_charged_minor: minor,
  offers_available: minor,
  vouchers_available: minor,
  credit_available_minor: minor,
})
export type Savings = z.infer<typeof savings>

// The SDK's option schema is strict, so a field added on the server would
// fail the parse. Accept and drop unknown fields instead.
const option = z.object({
  ...rideOptionEstimateSchema.shape,
  savings: savings.nullish(),
})
export const estimate = z.object({
  fleet_id: text,
  pickup: place,
  dropoff: place.nullable(),
  distance_meters: z.number().nullish(),
  duration_seconds: z.number().nullish(),
  options: z.array(option),
})
export const history = z.object({
  items: z.array(
    bookingSchema
      .pick({
        booking_id: true,
        fleet_id: true,
        status: true,
        scheduled_at: true,
        pickup: true,
        dropoff: true,
        ride_option: true,
        passenger_count: true,
      })
      .strip(),
  ),
})
export const status = rideStatusSchema.strip()
const envelope = {
  applied: z.boolean(),
  dry_run: z.boolean(),
  changes: z.array(z.object({ field: text, from: z.unknown(), to: z.unknown() })),
  proposal: z
    .object({
      id: text,
      expires_at: z.iso.datetime({ offset: true }),
      notes: z.array(z.object({ text, code: text.optional() })).optional(),
    })
    .nullish(),
}
const trip = {
  fleet_id: text,
  pickup: place,
  dropoff: place.nullable(),
  price: ridePriceSchema,
  action_link: z.object({ url: text, label: text }).nullable(),
  savings: savings.nullish(),
}
export const ride = z.object({
  ...envelope,
  ride_request: z
    .object({
      ...trip,
      booking_id: text.nullable(),
      next_step: z.enum(['confirm', 'track', 'finish_payment', 'send_checkout_link']),
    })
    .nullable(),
})
export type Ordered = NonNullable<z.infer<typeof ride>['ride_request']>
export const quote = z.object({
  ...envelope,
  quote_request: z.object({ ...trip, quote_id: text.nullable() }).nullable(),
})
export const cancel = z.object({
  ...envelope,
  booking_action: z
    .object({ booking_id: text, outcome: z.literal('cancellation_committed') })
    .nullable(),
})
export const places = z.object({
  places: z.array(
    z.object({
      name: text,
      address: text,
      place_id: text.nullable(),
      latitude: z.number(),
      longitude: z.number(),
    }),
  ),
  // Where Meter centred the search: the rider's position when the app sent
  // one, else its own guess from the request's network (approximate).
  area: z.object({ label: text, approximate: z.boolean() }).nullish(),
})
export type Area = NonNullable<z.infer<typeof places>['area']>
export type Place = z.infer<typeof places>['places'][number]

// Wallet, offers, vouchers and referrals with this fleet. Credit comes from
// the fleet (refunds, support, promotions); riders can't add money.
const when = text.nullable()
export const offer = z.object({
  offer_id: text,
  code: text.nullable(),
  label: text,
  source: text,
  discount: z.object({
    type: text,
    percentage: z.number().nullable(),
    amount_minor: minor.nullable(),
    max_minor: minor.nullable(),
    currency: text.nullable(),
  }),
  min_fare_minor: minor.nullable(),
  new_riders_only: z.boolean(),
  uses_left: minor.nullable(),
  expires_at: when,
})
export const voucher = z.object({
  voucher_id: text,
  organization_name: text,
  rides_left: minor,
  max_per_ride_minor: minor,
  currency: text,
  expires_at: when,
  rules: z.object({
    areas: z.array(z.object({ label: text.nullable() })),
    area_match: text,
    schedule: z
      .object({
        timezone: text,
        windows: z.array(z.object({ days: z.array(z.number()), start: text, end: text })),
      })
      .nullable(),
  }),
})
export const wallet = z.object({
  fleet_id: text,
  currency: text.nullable(),
  balance: z.object({ promo_minor: minor, credit_minor: minor, total_minor: minor }),
  expiring: z.array(z.object({ amount_minor: minor, expires_at: text })),
  use_credit_on_rides: z.boolean(),
  offers: z.array(offer),
  vouchers: z.array(voucher),
  activity: z.array(
    z.object({
      id: text,
      at: text,
      type: text,
      credit_kind: text,
      amount_minor: minor.nullable(),
      rides: minor.nullable(),
      currency: text.nullable(),
      reason: text,
    }),
  ),
})
const terms = z.object({
  discount_percentage: z.number(),
  // Set when the reward is an amount; older servers only send a percentage.
  amount_off_minor: minor.nullish(),
  max_discount_minor: minor,
  currency: text,
  rides: minor,
  expiry_days: minor,
})
const invite = z.object({
  status: text,
  blocked_reason: text.nullable(),
  signed_up_at: text,
  first_ride_at: when,
  rewarded_at: when,
})
export const referral = z.object({
  fleet_id: text,
  program_on: z.boolean(),
  code: text,
  link: text,
  terms,
  rewards_this_year: minor,
  yearly_reward_limit: minor,
  invites: z.array(invite),
  referred_by: invite.nullable(),
})
export const redemption = z.object({
  ...envelope,
  redemption: z
    .object({
      kind: text,
      code: text,
      offer: offer.nullable(),
      voucher: voucher.nullable(),
      referral: terms.nullable(),
    })
    .nullable(),
})
export const preferences = z.object({
  ...envelope,
  wallet_preferences: z.object({ fleet_id: text, use_credit_on_rides: z.boolean() }).nullable(),
})
export type Wallet = z.infer<typeof wallet>
export type Offer = z.infer<typeof offer>
export type Voucher = z.infer<typeof voucher>
export type Referral = z.infer<typeof referral>
export type ReferralTerms = z.infer<typeof terms>
export type Booking = z.infer<typeof history>['items'][number]
export type Estimate = z.infer<typeof estimate>
export type Status = z.infer<typeof status>
export function address(place: z.infer<typeof ridePlaceSchema> | null) {
  return place?.address || place?.name || ''
}
/** Minor units as the rider reads them, e.g. 1546 USD → $15.46. */
export function money(minor: number, currency: string | null) {
  try {
    const format = new Intl.NumberFormat(undefined, { style: 'currency', currency: currency || 'USD' })
    return format.format(minor / 10 ** (format.resolvedOptions().maximumFractionDigits ?? 2))
  } catch {
    return (minor / 100).toFixed(2) + ' ' + (currency ?? '')
  }
}
