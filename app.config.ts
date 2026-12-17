import { z } from 'zod'
import type { ConfigContext, ExpoConfig } from 'expo/config'
import { existsSync, readFileSync } from 'node:fs'

export default ({ config }: ConfigContext): ExpoConfig => {
  const rider = existsSync('rider.json')
    ? z
        .strictObject({
          fleetId: z.uuid(),
          clientId: z.uuid(),
          identifier: z.string().regex(/^[a-z][a-z0-9]*(\.[a-z][a-z0-9]*){2,}$/),
          name: z.string().trim().min(1),
        })
        .parse(JSON.parse(readFileSync('rider.json', 'utf8')))
    : null
  if (!rider && (process.env.EAS_BUILD || process.env.REQUIRE_FLEET))
    throw Error('Configure a fleet with npm run configure first.')
  const identifier = rider?.identifier ?? 'co.meterapp.rider.preview'
  const plugins = [...(config.plugins ?? [])]
  if (process.env.SENTRY_PROJECT && process.env.SENTRY_ORG)
    plugins.push([
      '@sentry/react-native/expo',
      { organization: process.env.SENTRY_ORG, project: process.env.SENTRY_PROJECT },
    ])
  return {
    ...config,
    name: rider?.name ?? 'Rider Preview',
    slug: 'meter-rider',
    scheme: identifier,
    ios: { ...config.ios, bundleIdentifier: identifier },
    android: { ...config.android, package: identifier },
    plugins,
    extra: { ...config.extra, ...(rider ? { rider } : {}) },
  }
}
