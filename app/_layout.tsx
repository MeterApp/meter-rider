import { Stack } from 'expo-router'
import { useEffect, useMemo, useState } from 'react'
import { ActivityIndicator, Alert, Image, View } from 'react-native'
import { Button, Column, Host, RNHostView, Text } from '@expo/ui'
import * as SecureStore from 'expo-secure-store'
import { accessToken, config, hasSession, signIn, signOut } from '../src/auth'
import { profile, type Fleet } from '../src/fleet'
import { sample, previewTransport } from '../src/preview'
import { rider } from '../src/rides'
import { Session, useOperation } from '../src/session'
import { report } from '../src/telemetry'
import type { Booking } from '../src/contracts'

export default function Root() {
  const [fleet, setFleet] = useState<Fleet>()
  const [failed, setFailed] = useState(false)
  const [attempt, retry] = useState(0)
  const [signedIn, setSignedIn] = useState(false)
  const [current, select] = useState<Booking>()
  const [places, setPlaces] = useState<string[]>([])
  const [note, changeNote] = useState('')
  const { busy, run } = useOperation()
  useEffect(() => {
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 15000)
    let active = true
    async function load() {
      const f = config ? await profile(config.fleetId, controller.signal) : sample
      const signed = await hasSession()
      const stored = signed ? await SecureStore.getItemAsync('preferences.' + f.id) : null
      if (!active) return
      if (stored) {
        const data = JSON.parse(stored)
        setPlaces(data.places)
        changeNote(data.note)
      }
      setFleet(f)
      setSignedIn(signed)
    }
    load()
      .catch(() => {
        if (active) {
          setFailed(true)
          report('profile_loaded')
        }
      })
      .finally(() => clearTimeout(timeout))
    return () => {
      active = false
      clearTimeout(timeout)
      controller.abort()
    }
  }, [attempt])
  const api = useMemo(
    () =>
      config
        ? rider(config.fleetId, accessToken)
        : rider(sample.id, async () => 'preview', previewTransport()),
    [signedIn],
  )
  if (!fleet)
    return (
      <View style={{ flex: 1, justifyContent: 'center' }}>
        {failed ? (
          <Host matchContents seedColor="black">
            <Button
              label="Retry loading fleet"
              onPress={() => {
                setFailed(false)
                retry(attempt + 1)
              }}
            />
          </Host>
        ) : (
          <ActivityIndicator />
        )}
      </View>
    )
  async function persist(next: string[], text: string) {
    if (config)
      await SecureStore.setItemAsync(
        'preferences.' + config.fleetId,
        JSON.stringify({ places: next, note: text }),
        { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY },
      )
    setPlaces(next)
    changeNote(text)
  }
  function logout() {
    void run(
      'settings',
      async () => {
        await persist([], '')
        if (config) await signOut()
        select(undefined)
        setSignedIn(false)
      },
      'Could not clear this device. Please try again.',
    )
  }
  if (!signedIn)
    return (
      <View style={{ flex: 1, justifyContent: 'center', backgroundColor: 'white' }}>
        <Host matchContents={{ vertical: true }} seedColor={fleet.color} colorScheme="light">
          <Column alignment="center" spacing={20} style={{ padding: 28, width: '100%' }}>
            {fleet.logo && (
              <RNHostView matchContents>
                <Image
                  source={{ uri: fleet.logo }}
                  resizeMode="contain"
                  style={{ width: 90, height: 90 }}
                />
              </RNHostView>
            )}
            <Text textStyle={{ fontSize: 34, fontWeight: 'bold', textAlign: 'center' }}>
              {fleet.name}
            </Text>
            <Text textStyle={{ textAlign: 'center' }}>
              {config
                ? 'Sign in with Meter to book a ride and see your trips with ' + fleet.name + '.'
                : 'Explore sample rides. No driver will be called and no payment will be taken.'}
            </Text>
            <Button
              testID="start"
              disabled={busy}
              label={busy ? 'Opening…' : config ? 'Continue with Meter' : 'Try preview'}
              onPress={() =>
                void run(
                  'signed_in',
                  async () => {
                    if (!(await signIn())) return false
                    setSignedIn(true)
                  },
                  'Meter sign-in failed. Check your connection and try again.',
                )
              }
            />
            {config && (
              <Button
                variant="text"
                label="About sign-in"
                onPress={() =>
                  Alert.alert(
                    'Meter account',
                    'Only continue if you trust this app. Meter will show what the app can access. Your account may include trips with other fleets.',
                  )
                }
              />
            )}
          </Column>
        </Host>
      </View>
    )
  return (
    <Session.Provider
      value={{
        fleet,
        api,
        logout,
        current,
        select,
        places,
        note,
        save: (next) => persist(next, note),
        setNote: (text) => persist(places, text),
      }}
    >
      <Stack
        screenOptions={{ headerTintColor: fleet.color, headerBackButtonDisplayMode: 'minimal' }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="plan" options={{ title: 'Plan your ride' }} />
        <Stack.Screen name="details" options={{ title: 'Ride details' }} />
        <Stack.Screen name="preferences" options={{ title: 'Pickup preferences' }} />
        <Stack.Screen name="places" options={{ title: 'Saved places' }} />
      </Stack>
    </Session.Provider>
  )
}
