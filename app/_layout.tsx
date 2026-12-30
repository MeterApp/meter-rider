import { DarkTheme, DefaultTheme, Stack, ThemeProvider as NavigationTheme } from 'expo-router'
import { useEffect, useMemo, useState } from 'react'
import { ActivityIndicator, Alert, Text, View, useColorScheme, useWindowDimensions } from 'react-native'
import { StatusBar } from 'expo-status-bar'
import * as SecureStore from 'expo-secure-store'
import { accessToken, config, hasSession, previewBrand, signIn, signOut } from '../src/auth'
import { TripProvider } from '../src/booking'
import { profile, type Fleet } from '../src/fleet'
import { sample, previewTransport } from '../src/preview'
import { rider } from '../src/rides'
import { forgetPhone, usePush } from '../src/notifications'
import { clearWallet } from '../src/payments'
import { openPrivacyPolicy, Session, useOperation } from '../src/session'
import { enabled, report } from '../src/telemetry'
import * as Sentry from '@sentry/react-native'
import type { Booking } from '../src/contracts'
import { Button, Logo, Screen, ThemeProvider, useTheme } from '../src/ui'
import { colors } from '../src/colors'
import { type } from '../src/theme'

// Under any screen opened by a link, so Back has somewhere to go.
export const unstable_settings = { anchor: '(tabs)' }

function Root() {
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
      const f = config ? await profile(config.fleetId, controller.signal) : { ...sample, ...previewBrand }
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
      <Screen
        footer={
          failed ? (
            <Button
              label="Try again"
              onPress={() => {
                setFailed(false)
                retry(attempt + 1)
              }}
            />
          ) : undefined
        }
      >
        <StatusBar style="auto" />
        <View style={{ paddingTop: 200, gap: 8, alignItems: 'center' }}>
          {failed ? (
            <>
              <Text style={[type.headline, { color: colors.label }]}>Couldn’t load the app</Text>
              <Text style={[type.subhead, { color: colors.secondary }]}>Check your connection and try again.</Text>
            </>
          ) : (
            <ActivityIndicator color={colors.label} />
          )}
        </View>
      </Screen>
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
        if (config) {
          // Needs the session, so it goes before signing out.
          await forgetPhone().catch(() => report('settings'))
          await clearWallet().catch(() => report('settings'))
          await signOut()
        }
        select(undefined)
        setSignedIn(false)
      },
      'Could not clear this device. Please try again.',
    )
  }
  if (!signedIn)
    return (
      <ThemeProvider brand={fleet.color}>
        <Welcome
          fleet={fleet}
          busy={busy}
          onStart={() =>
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
      </ThemeProvider>
    )
  return (
    <ThemeProvider brand={fleet.color}>
    <StatusBar style="auto" />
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
      <TripProvider>
        <ThemedStack />
      </TripProvider>
    </Session.Provider>
    </ThemeProvider>
  )
}

function ThemedStack() {
  usePush()
  const { accent } = useTheme()
  // Native headers take their appearance from the navigator, not from the colors below.
  const scheme = useColorScheme()
  return (
    <NavigationTheme value={scheme === 'light' ? DefaultTheme : DarkTheme}>
      <Stack
        screenOptions={{
          headerTintColor: accent,
          headerBackButtonDisplayMode: 'minimal',
          headerStyle: { backgroundColor: colors.background },
          headerTitleStyle: { color: colors.label },
          headerShadowVisible: false,
          contentStyle: { backgroundColor: colors.background },
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="plan" options={{ title: 'Where to?' }} />
        <Stack.Screen name="order" options={{ title: '' }} />
        <Stack.Screen name="details" options={{ title: 'Ride details' }} />
        <Stack.Screen name="preferences" options={{ title: 'Pickup preferences' }} />
        <Stack.Screen name="notifications" options={{ title: 'Notifications' }} />
        <Stack.Screen name="places" options={{ title: 'Saved places' }} />
        <Stack.Screen name="wallet" options={{ title: 'Wallet' }} />
        <Stack.Screen name="redeem" options={{ title: 'Add a code' }} />
        <Stack.Screen name="referral" options={{ title: 'Invite friends' }} />
      </Stack>
    </NavigationTheme>
  )
}

function Welcome({ fleet, busy, onStart }: { fleet: Fleet; busy: boolean; onStart: () => void }) {
  const { height } = useWindowDimensions()
  return (
    <Screen
      footer={
        <>
          <Button
            testID="start"
            label={config ? 'Continue with Meter' : 'Try preview'}
            busy={busy}
            busyLabel="Opening Meter…"
            onPress={onStart}
          />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center' }}>
            {config && (
              <Button
                variant="tertiary"
                label="About sign-in"
                onPress={() =>
                  Alert.alert(
                    'Meter account',
                    'Only continue if you trust this app. Meter will show what the app can access. Your account may include trips with other fleets.',
                  )
                }
              />
            )}
            <Button variant="tertiary" label="Privacy policy" onPress={openPrivacyPolicy} />
          </View>
        </>
      }
    >
      <StatusBar style="auto" />
      <View style={{ paddingTop: height * 0.3, paddingHorizontal: 8, gap: 14 }}>
        <Logo uri={fleet.logo} size={72} />
        <Text accessibilityRole="header" style={[type.largeTitle, { color: colors.label, marginTop: 6 }]}>
          {fleet.name}
        </Text>
        <Text style={[type.body, { color: colors.secondary, lineHeight: 24 }]}>
          {config
            ? 'Book rides with ' + fleet.name + ' in a few taps. Sign in once with your Meter account.'
            : 'Explore sample rides. No driver will be called and no payment will be taken.'}
        </Text>
      </View>
    </Screen>
  )
}

export default enabled ? Sentry.wrap(Root) : Root
