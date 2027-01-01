import { z } from 'zod'
import type { ConfigContext, ExpoConfig } from 'expo/config'
import { existsSync, readFileSync } from 'node:fs'

// brand.json (optional): launcher icons for any build, and a name, color and logo for the offline preview.
// A connected app takes its name, color and logo from the fleet's Meter profile instead.
const image = z.string().refine((path) => existsSync(path), 'Image not found')
const brandSchema = z.strictObject({
  name: z.string().trim().min(1).optional(),
  color: z.string().regex(/^#[0-9a-f]{6}$/i).optional(),
  logo: z.url({ protocol: /^https$/ }).optional(),
  icon: image.optional(),
  androidIcon: image.optional(),
})

// The fleet app's Firebase file turns Android notifications on. iPhone needs none. See docs/push.md.
function firebaseFile(identifier: string) {
  const path = 'google-services.json'
  if (!existsSync(path)) return undefined
  // Another app's file builds, then never receives anything.
  if (!readFileSync(path, 'utf8').includes('"package_name": "' + identifier + '"'))
    throw Error(path + ' is for a different app than ' + identifier)
  return './' + path
}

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
          // iPhone shows the route on Apple Maps unless this is "drawn", for a fleet that doesn't
          // want places found through Google on another company's map. See docs/design.md.
          maps: z.enum(['apple', 'drawn']).optional(),
          // iPhone notifications, once Meter has the Apple team's push key. The app
          // identifier needs Push Notifications turned on, or signing fails.
          push: z.boolean().optional(),
        })
        .parse(JSON.parse(readFileSync('rider.json', 'utf8')))
    : null
  if (!rider && (process.env.EAS_BUILD || process.env.REQUIRE_FLEET))
    throw Error('Configure a fleet with npm run configure first.')
  const brand = existsSync('brand.json')
    ? brandSchema.parse(JSON.parse(readFileSync('brand.json', 'utf8')))
    : null
  const identifier = rider?.identifier ?? 'co.meterapp.rider.preview'
  const iosPush = !!rider?.push
  const android = rider ? firebaseFile(identifier) : undefined
  const plugins: NonNullable<ExpoConfig['plugins']> = [
    ...(config.plugins ?? []),
    [
      'expo-notifications',
      {
        // Without it the app has no push entitlement, which a profile without push would refuse to sign.
        enableRemoteNotifications: iosPush,
        defaultChannel: 'trip_dispatch_updates',
        ...(brand?.androidIcon ? { icon: brand.androidIcon } : {}),
        ...(brand?.color ? { color: brand.color } : {}),
      },
    ],
    [
      '@stripe/stripe-react-native',
      {
        merchantIdentifier: rider?.merchantId ?? [],
        enableGooglePay: true,
        // CocoaPods keeps React Native's static linking; Stripe's Swift package needs dynamic frameworks.
        disableSPM: true,
      },
    ],
  ]
  if (process.env.SENTRY_PROJECT && process.env.SENTRY_ORG)
    plugins.push([
      '@sentry/react-native/expo',
      { organization: process.env.SENTRY_ORG, project: process.env.SENTRY_PROJECT },
    ])
  return {
    ...config,
    name: rider?.name ?? brand?.name ?? 'Rider Preview',
    ...(brand?.icon ? { icon: brand.icon } : {}),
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
    android: {
      ...config.android,
      package: identifier,
      ...(android ? { googleServicesFile: android } : {}),
      ...(brand?.androidIcon
        ? {
            adaptiveIcon: {
              foregroundImage: brand.androidIcon,
              backgroundColor: brand.color ?? '#ffffff',
            },
          }
        : {}),
    },
    plugins,
    extra: {
      ...config.extra,
      ...(rider ? { rider: { ...rider, push: { ios: iosPush, android: !!android } } } : {}),
      ...(!rider && brand
        ? {
            // Expo rewrites undefined and null here, so absent values are left out.
            brand: Object.fromEntries(
              Object.entries({ name: brand.name, color: brand.color, logo: brand.logo }).filter(
                ([, value]) => value,
              ),
            ),
          }
        : {}),
    },
  }
}
