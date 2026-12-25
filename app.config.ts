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

// The fleet app's Firebase files turn notifications on, one platform each. See docs/push.md.
const FIREBASE = { ios: 'GoogleService-Info.plist', android: 'google-services.json' } as const
function firebaseFile(platform: keyof typeof FIREBASE, identifier: string) {
  const path = FIREBASE[platform]
  if (!existsSync(path)) return undefined
  // Another app's file builds, then never receives anything.
  const text = readFileSync(path, 'utf8')
  const matches =
    platform === 'ios'
      ? new RegExp('<key>BUNDLE_ID</key>\\s*<string>' + identifier.replaceAll('.', '\\.') + '</string>').test(text)
      : text.includes('"package_name": "' + identifier + '"')
  if (!matches) throw Error(path + ' is for a different app than ' + identifier)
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
          // The fleet's Apple Pay merchant ID, in the fleet's own Apple team.
          // Without it the payment sheet offers cards and Google Pay only.
          merchantId: z
            .string()
            .regex(/^merchant(\.[A-Za-z0-9-]+)+$/)
            .optional(),
          // iPhone shows the route on Apple Maps unless this is "drawn", for a fleet that doesn't
          // want places found through Google on another company's map. See docs/design.md.
          maps: z.enum(['apple', 'drawn']).optional(),
        })
        .parse(JSON.parse(readFileSync('rider.json', 'utf8')))
    : null
  if (!rider && (process.env.EAS_BUILD || process.env.REQUIRE_FLEET))
    throw Error('Configure a fleet with npm run configure first.')
  const brand = existsSync('brand.json')
    ? brandSchema.parse(JSON.parse(readFileSync('brand.json', 'utf8')))
    : null
  const identifier = rider?.identifier ?? 'co.meterapp.rider.preview'
  const ios = rider ? firebaseFile('ios', identifier) : undefined
  const android = rider ? firebaseFile('android', identifier) : undefined
  const plugins: NonNullable<ExpoConfig['plugins']> = [
    ...(config.plugins ?? []),
    [
      'expo-notifications',
      {
        // Without it the app has no push entitlement, which a profile without push would refuse to sign.
        enableRemoteNotifications: !!ios,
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
  if (ios)
    plugins.push(
      './plugins/firebase-ios.cjs',
      // Firebase's Swift packages need dynamic frameworks, which rule out Expo's prebuilt modules.
      ['expo-build-properties', { ios: { useFrameworks: 'dynamic', usePrecompiledModules: false } }],
    )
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
      ...(ios ? { googleServicesFile: ios } : {}),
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
      ...(rider ? { rider: { ...rider, push: { ios: !!ios, android: !!android } } } : {}),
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
