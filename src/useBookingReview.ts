import { useFocusEffect } from 'expo-router'
import * as SecureStore from 'expo-secure-store'
import * as StoreReview from 'expo-store-review'
import { useCallback } from 'react'
import { AppState } from 'react-native'
import { config } from './auth'
import { reviewOnce, scheduleReview } from './review'
import { report, track } from './telemetry'

const key = 'review.requested.' + config?.fleetId
const ask = reviewOnce({
  requested: async () => !!(await SecureStore.getItemAsync(key)),
  available: StoreReview.isAvailableAsync,
  remember: () =>
    SecureStore.setItemAsync(key, '1', {
      keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    }),
  request: async () => {
    track('store_review_requested')
    await StoreReview.requestReview()
  },
})

export function useBookingReview(ready: boolean) {
  useFocusEffect(
    useCallback(() => {
      if (!config || __DEV__ || !ready || AppState.currentState !== 'active') return
      const cancel = scheduleReview((visible) => {
        void ask(() => visible() && AppState.currentState === 'active').catch(() =>
          report('store_review_requested'),
        )
      })
      const subscription = AppState.addEventListener('change', (state) => {
        if (state !== 'active') cancel()
      })
      return () => {
        cancel()
        subscription.remove()
      }
    }, [ready]),
  )
}
