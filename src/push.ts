// Notification choices and this phone's registration, kept by Meter for this
// fleet's app only. Pure, so tests can run it. The phone's side is notifications.ts.
import { z } from 'zod'
import { origin } from './fleet.ts'

export const settings = z.object({
  trip_updates: z.boolean(),
  offers: z.boolean(),
  offers_per_week: z.number().int(),
  /** False until the rider has said yes or no to offers. */
  offers_answered: z.boolean(),
})
export type Settings = z.infer<typeof settings>
export type Permission = 'granted' | 'provisional' | 'denied'
export type Update = Partial<Omit<Settings, 'offers_answered'>> & {
  device?: { token: string; platform: 'ios' | 'android'; permission: Permission; app_version?: string }
}
const opened = z.object({
  ended: z.boolean(),
  dropoff: z
    .object({
      name: z.string(),
      address: z.string(),
      place_id: z.string().nullable(),
      latitude: z.number(),
      longitude: z.number(),
    })
    .nullable(),
  promo_code: z.string().nullable(),
})

export function pushApi(token: () => Promise<string>, transport: typeof fetch = fetch) {
  async function send(method: string, path = '', body?: unknown) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 15000)
    try {
      const res = await transport(origin + '/api/rider-app/push' + path, {
        method,
        headers: {
          Authorization: 'Bearer ' + (await token()),
          ...(body ? { 'Content-Type': 'application/json' } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
        signal: controller.signal,
      })
      if (!res.ok) throw Error('Notifications unavailable')
      return await res.json()
    } finally {
      clearTimeout(timer)
    }
  }
  return {
    load: async () => settings.parse(await send('GET')),
    save: async (update: Update) => settings.parse(await send('PUT', '', update)),
    /** Stops notifications to this phone, for sign-out. */
    forget: async (device: string) => void (await send('DELETE', '', { token: device })),
    /** What an offer the rider tapped is for. */
    openOffer: async (id: string) =>
      opened.parse(await send('POST', '/offers/' + z.uuid().parse(id) + '/open')),
  }
}

/** What Meter sent with a notification. iPhones keep it on the trigger, Android on the content. */
export const sentWith = (request: { content: { data?: unknown }; trigger: unknown }) => ({
  ...(request.trigger as { payload?: object } | null)?.payload,
  ...(request.content.data as object | null | undefined),
})

/** Where a tapped notification leads. Its contents are a hint: rides and offers are looked up again. */
export function destination(data: unknown): { ride: string } | { offer: string } | null {
  const found = z
    .object({ type: z.string().optional(), offerId: z.uuid().optional(), scheduledRideId: z.uuid().optional() })
    .safeParse(data).data
  if (found?.type === 'fleet_offer' && found.offerId) return { offer: found.offerId }
  if (found?.scheduledRideId) return { ride: found.scheduledRideId }
  return null
}

/** Settings for the offline preview: nothing is registered or sent. */
export function previewPush(): ReturnType<typeof pushApi> {
  let now: Settings = { trip_updates: true, offers: false, offers_per_week: 2, offers_answered: false }
  return {
    load: async () => now,
    save: async ({ device, ...next }) => {
      now = { ...now, ...next, offers_answered: now.offers_answered || next.offers !== undefined }
      return now
    },
    forget: async () => undefined,
    openOffer: async () => ({ ended: true, dropoff: null, promo_code: null }),
  }
}
