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
const place = ridePlaceSchema
export const estimate = z.object({
  fleet_id: text,
  pickup: place,
  dropoff: place.nullable(),
  options: z.array(rideOptionEstimateSchema),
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
})
export type Place = z.infer<typeof places>['places'][number]
export type Booking = z.infer<typeof history>['items'][number]
export type Estimate = z.infer<typeof estimate>
export type Status = z.infer<typeof status>
export function address(place: z.infer<typeof ridePlaceSchema> | null) {
  return place?.address || place?.name || ''
}
