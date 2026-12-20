import { z } from 'zod'
import { requiredUpdate, type InstalledApp } from './update.ts'
export const origin = 'https://www.meterapp.co'
export const resource = origin + '/api/mcp/rider'
export const issuer = 'https://cjfmupwspycojnqyfxbx.supabase.co/auth/v1'
export const uuid = z.uuid()
export const setupKey = z.templateLiteral(['rider_pk_', uuid])
export function lookup(value: string) {
  return z.union([setupKey, uuid]).parse(value)
}
export function link(url: string) {
  const u = new URL(url)
  if (![origin, 'https://meterapp.co'].includes(u.origin) || u.username || u.password)
    throw Error('Unsafe destination')
  return u.href
}
const profileSchema = z.object({
  fleet_id: uuid,
  slug: z.string().regex(/^[a-z0-9][a-z0-9_-]*$/i),
  name: z.string().trim().min(1),
  icon_url: z.string().nullable(),
  branding: z.object({ primary_color: z.string().nullable() }),
  contact_rules: z.object({
    dispatch_phone: z.string().nullable(),
    contact_phone: z.string().nullable(),
  }),
  serviceability: z
    .object({
      accepts_bookings: z.boolean().optional(),
      paused: z.boolean().optional(),
    })
    .optional(),
  ride_catalog: z.array(
    z.object({ id: z.string(), name: z.string(), service_type: z.string(), capacity: z.number() }),
  ),
  publish_status: z.string(),
})
export class FleetUnavailable extends Error {}

function phone(value: string | null) {
  return value && /^\+?[\d ().-]+$/.test(value) && /\d/.test(value) ? value : null
}

export async function profile(input: string, signal?: AbortSignal, app?: InstalledApp) {
  const key = lookup(input)
  const res = await fetch(origin + '/api/rider/fleets/' + key + '/profile', { signal })
  if (app && res.status === 404) {
    const code = (await res.json()).error?.code
    if (code === 'unpublished' || code === 'rider_fleet_profile_not_found')
      throw new FleetUnavailable()
  }
  if (!res.ok)
    throw Error(
      'Fleet unavailable. Check that the profile is published and copy the latest setup key from the dashboard.',
    )
  const body = await res.json()
  const p = profileSchema.parse(body.profile)
  if (uuid.safeParse(key).success && p.fleet_id !== key) throw Error('Wrong fleet')
  if (p.publish_status === 'hidden_unavailable') throw new FleetUnavailable('Fleet unavailable')
  const color = p.branding.primary_color
  const contact = phone(p.contact_rules.contact_phone)
  const dispatch = phone(p.contact_rules.dispatch_phone)
  return {
    id: p.fleet_id,
    name: p.name,
    slug: p.slug,
    logo: p.icon_url?.startsWith('https://') ? p.icon_url : null,
    color: color && /^#[0-9a-f]{6}$/i.test(color) ? color : null,
    phone: dispatch || contact,
    contact: contact || dispatch,
    availability: p.serviceability?.paused
      ? ('paused' as const)
      : p.serviceability?.accepts_bookings === false
        ? ('unavailable' as const)
        : p.serviceability?.accepts_bookings === true
          ? ('available' as const)
          : undefined,
    update: app && requiredUpdate(app, body.rider_app_updates),
    rides: p.ride_catalog,
  }
}
export type Fleet = Awaited<ReturnType<typeof profile>>
export function registration(name: string, slug: string, identifier: string) {
  if (!/^[a-z][a-z0-9]*(\.[a-z][a-z0-9]*){2,}$/.test(identifier))
    throw Error('Use a lowercase reverse domain name for the app identifier')
  return {
    client_name: name + ' Rider',
    client_uri: origin + '/' + slug,
    redirect_uris: [identifier + '://oauth'],
    grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'],
    token_endpoint_auth_method: 'none',
    application_type: 'native',
  }
}
