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
          contact: z.string().regex(/^\+?[\d ().-]+$/).optional(),
          // The fleet's Apple Pay merchant ID, in the fleet's own Apple team.
          // Without it the payment sheet offers cards and Google Pay only.
          merchantId: z
            .string()
            .regex(/^merchant(\.[A-Za-z0-9-]+)+$/)
            .optional(),
        })
        .parse(JSON.parse(readFileSync('rider.json', 'utf8')))
    : null
  if (!rider && (process.env.EAS_BUILD || process.env.REQUIRE_FLEET))
    throw Error('Configure a fleet with npm run configure first.')
  const identifier = rider?.identifier ?? 'co.meterapp.rider.preview'
  const plugins = [
    ...(config.plugins ?? []),
    [
      '@stripe/stripe-react-native',
      {
        merchantIdentifier: rider?.merchantId ?? [],
        enableGooglePay: true,
        // CocoaPods keeps React Native's static linking; Stripe's Swift package needs dynamic frameworks.
        disableSPM: true,
      },
    ] as [string, unknown],
  ]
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
    ios: {
      ...config.ios,
      bundleIdentifier: identifier,
      infoPlist: {
        ...config.ios?.infoPlist,
        // Stripe's payment sheet links the card scanner, so App Store Connect
        // rejects the upload (ITMS-90683) without a camera purpose string.
        NSCameraUsageDescription: 'Scan a card to fill in its details.',
      },
    },
    android: { ...config.android, package: identifier },
    plugins,
    extra: { ...config.extra, ...(rider ? { rider } : {}) },
  }
}
