import * as Sentry from '@sentry/react-native'
import { Platform } from 'react-native'
import { config } from './auth'
import { scrub } from './scrub'

const dsn = process.env.EXPO_PUBLIC_SENTRY_DSN
const analytics = process.env.EXPO_PUBLIC_ANALYTICS_URL
type EventName =
  | 'quote_opened'
  | 'signed_in'
  | 'prices_loaded'
  | 'review_opened'
  | 'ride_requested'
  | 'store_review_requested'
  | 'checkout_opened'
  | 'quote_requested'
  | 'ride_cancelled'
  | 'activity_loaded'
  | 'location_requested'
  | 'settings'
  | 'profile_loaded'
  | 'link_opened'
  | 'wallet_opened'
  | 'payment_finished'
  | 'wallet_loaded'
  | 'code_redeemed'
  | 'referral_shared'
  | 'push_registered'
  | 'offer_opened'
export const enabled = !!(config && dsn)
if (enabled) {
  Sentry.init({
    dsn,
    sendDefaultPii: false,
    enableNative: true,
    enableNativeCrashHandling: true,
    enableAutoSessionTracking: false,
    attachScreenshot: false,
    attachViewHierarchy: false,
    tracesSampleRate: 0,
    maxBreadcrumbs: 0,
    beforeBreadcrumb: () => null,
    initialScope: { tags: { fleet_id: config!.fleetId } },
    beforeSend: (event) => scrub(event, Platform.OS),
  })
}
export function report(operation: EventName) {
  if (enabled)
    Sentry.captureMessage('Rider operation failed', { level: 'error', tags: { operation } })
}
export function track(event: EventName) {
  if (config && analytics?.startsWith('https://')) {
    void fetch(analytics, {
      method: 'POST',
      credentials: 'omit',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ event, platform: Platform.OS }),
    }).catch(() => undefined)
  }
}
