import * as Sentry from '@sentry/react-native'
import { Platform } from 'react-native'
import { config } from './auth'

const dsn = process.env.EXPO_PUBLIC_SENTRY_DSN
const analytics = process.env.EXPO_PUBLIC_ANALYTICS_URL
type EventName =
  | 'quote_opened'
  | 'signed_in'
  | 'prices_loaded'
  | 'review_opened'
  | 'ride_requested'
  | 'checkout_opened'
  | 'quote_requested'
  | 'ride_cancelled'
  | 'activity_loaded'
  | 'location_requested'
  | 'settings'
  | 'profile_loaded'
  | 'link_opened'
if (config && dsn) {
  Sentry.init({
    dsn,
    sendDefaultPii: false,
    enableNative: false,
    enableAutoSessionTracking: false,
    defaultIntegrations: false,
    beforeBreadcrumb: () => null,
    beforeSend(event) {
      if (!event.tags?.operation) return null
      return {
        type: undefined,
        event_id: event.event_id,
        timestamp: event.timestamp,
        level: 'error',
        message: 'Rider operation failed',
        tags: { operation: event.tags.operation, platform: Platform.OS },
        release: event.release,
      }
    },
  })
}
export function report(operation: EventName) {
  if (config && dsn)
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
