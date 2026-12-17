import { z } from 'zod'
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
  ride_catalog: z.array(
    z.object({ id: z.string(), name: z.string(), service_type: z.string(), capacity: z.number() }),
  ),
  publish_status: z.string().refine((s) => s !== 'hidden_unavailable'),
})
export async function profile(input: string, signal?: AbortSignal) {
  const key = lookup(input)
  const res = await fetch(origin + '/api/rider/fleets/' + key + '/profile', { signal })
  if (!res.ok)
    throw Error(
      'Fleet unavailable. Check that the profile is published and copy the latest setup key from the dashboard.',
    )
  const p = profileSchema.parse((await res.json()).profile)
  if (uuid.safeParse(key).success && p.fleet_id !== key) throw Error('Wrong fleet')
  const color = p.branding.primary_color
  const phone = p.contact_rules.dispatch_phone || p.contact_rules.contact_phone
  return {
    id: p.fleet_id,
    name: p.name,
    slug: p.slug,
    logo: p.icon_url?.startsWith('https://') ? p.icon_url : null,
    color: tint(color),
    phone: phone && /^\+?[\d ().-]+$/.test(phone) ? phone : null,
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

// Native tab and navigation labels appear against a light system background.
export function tint(color: string | null) {
  if (!color || !/^#[0-9a-f]{6}$/i.test(color)) return '#000000'
  const linear = (start: number) => {
    const v = parseInt(color.slice(start, start + 2), 16) / 255
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  }
  const lightness = 0.2126 * linear(1) + 0.7152 * linear(3) + 0.0722 * linear(5)
  return 1.05 / (lightness + 0.05) >= 4.5 ? color : '#000000'
}
