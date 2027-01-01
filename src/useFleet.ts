import * as Application from 'expo-application'
import { useCallback, useEffect, useRef, useState } from 'react'
import { AppState, Platform } from 'react-native'
import { config, previewBrand } from './auth'
import { FleetUnavailable, profile, type Fleet } from './fleet'
import { sample } from './preview'
import { report } from './telemetry'

const installed = {
  identifier: Application.applicationId,
  platform: Platform.OS,
  version: Application.nativeApplicationVersion,
  build: Application.nativeBuildVersion,
}

export function useFleet() {
  const [fleet, setFleet] = useState<Fleet | undefined>(
    config ? undefined : { ...sample, ...previewBrand },
  )
  const [hidden, setHidden] = useState(false)
  const [checking, setChecking] = useState(false)
  const [failed, setFailed] = useState(false)
  const pending = useRef<AbortController | null>(null)

  const refresh = useCallback(async () => {
    if (!config || pending.current) return
    const controller = new AbortController()
    pending.current = controller
    const timeout = setTimeout(() => controller.abort(), 15000)
    setChecking(true)
    setFailed(false)
    try {
      const next = await profile(config.fleetId, controller.signal, installed)
      if (pending.current !== controller) return
      // A billing lookup timeout omits accepts_bookings. Wait for a definitive
      // answer before lifting a known restriction.
      setFleet((previous) => ({
        ...next,
        availability: next.availability ?? previous?.availability,
      }))
      setHidden(false)
    } catch (error) {
      if (pending.current !== controller) return
      if (error instanceof FleetUnavailable) setHidden(true)
      else {
        setFailed(true)
        report('profile_loaded')
      }
    } finally {
      clearTimeout(timeout)
      if (pending.current === controller) {
        pending.current = null
        setChecking(false)
      }
    }
  }, [])

  useEffect(() => {
    if (!config) return
    void refresh()
    const listener = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refresh()
    })
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') void refresh()
    }, 5 * 60_000)
    return () => {
      listener.remove()
      clearInterval(timer)
      pending.current?.abort()
      pending.current = null
    }
  }, [refresh])
  return { fleet, hidden, checking, failed, refresh }
}
