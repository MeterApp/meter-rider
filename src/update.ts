import { z } from 'zod'

export type InstalledApp = {
  identifier: string | null
  platform: string
  version: string | null
  build: string | null
}

const number = z.string().regex(/^\d{1,10}(\.\d{1,10}){0,2}$/)
const release = z.object({
  identifier: z.string().regex(/^[a-z][a-z0-9]*(\.[a-z][a-z0-9]*){2,}$/),
  minimum_version: number,
  minimum_build: number.optional(),
})
const rule = z.discriminatedUnion('platform', [
  release.extend({ platform: z.literal('ios'), app_store_id: z.string().regex(/^[1-9]\d{0,18}$/) }),
  release.extend({ platform: z.literal('android') }),
])

// Compare numeric components, including dotted iOS build numbers. A new
// marketing version can restart its build counter.
function compare(installed: string | null, minimum: string) {
  const parts = number.safeParse(installed).data?.split('.').map(Number)
  if (!parts) return undefined
  const floor = minimum.split('.').map(Number)
  for (let i = 0; i < 3; i++) {
    const difference = (parts[i] ?? 0) - (floor[i] ?? 0)
    if (difference) return difference
  }
  return 0
}

export function requiredUpdate(app: InstalledApp, rules: unknown) {
  if (!Array.isArray(rules)) return
  for (const entry of rules) {
    const r = rule.safeParse(entry).data
    if (!r || r.identifier !== app.identifier || r.platform !== app.platform) continue
    const version = compare(app.version, r.minimum_version)
    if (version === undefined || version > 0) continue
    if (version === 0 && (!r.minimum_build || (compare(app.build, r.minimum_build) ?? 0) >= 0))
      continue
    return r.platform === 'ios'
      ? 'https://apps.apple.com/app/id' + r.app_store_id
      : 'https://play.google.com/store/apps/details?id=' + r.identifier
  }
}
