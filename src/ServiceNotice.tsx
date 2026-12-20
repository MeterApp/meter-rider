import { StatusBar } from 'expo-status-bar'
import { Alert, Linking, Platform, Text, View } from 'react-native'
import { config } from './auth'
import type { Fleet } from './fleet'
import { call, site, useSession, type ProfileCheck } from './session'
import { report } from './telemetry'
import { colors } from './colors'
import { type } from './theme'
import { Button, LargeTitle, Logo, Message, Screen, ThemeProvider } from './ui'

export function BookingPause({ header = false }: { header?: boolean }) {
  const { fleet, check } = useSession()
  return <ServiceNotice fleet={fleet} check={check} header={header} paused />
}

export function ServiceNotice({
  fleet,
  check,
  header,
  paused,
  hidden,
}: {
  fleet?: Fleet
  check: ProfileCheck
  header?: boolean
  paused?: boolean
  hidden?: boolean
}) {
  const name = fleet?.name ?? config!.name
  const phone = fleet?.contact ?? (hidden ? config?.contact : undefined)
  const update = !hidden && fleet?.update
  const store = Platform.OS === 'ios' ? 'App Store' : 'Google Play'
  const contact = phone
    ? { label: 'Call fleet', onPress: () => call(phone) }
    : fleet && !hidden
      ? { label: 'Contact fleet', onPress: () => site(fleet, 'contact') }
      : null
  const action = update
    ? {
        label: 'Update on ' + store,
        onPress: () =>
          void Linking.openURL(update).catch(() => {
            report('link_opened')
            Alert.alert('Couldn’t open ' + store, 'Search for ' + name + ' in the store.')
          }),
      }
    : contact

  return (
    <ThemeProvider brand={fleet?.color ?? null}>
      <Screen
        header={header}
        footer={
          <>
            {action && <Button {...action} />}
            {update && contact && <Button variant="secondary" {...contact} />}
            <Button
              variant={action ? 'tertiary' : 'primary'}
              label="Check again"
              busy={check.checking}
              busyLabel="Checking…"
              onPress={check.refresh}
            />
          </>
        }
      >
        <StatusBar style="auto" />
        <View style={{ paddingTop: 48, gap: 12 }}>
          <Logo uri={fleet?.logo ?? null} size={64} />
          <LargeTitle>
            {update ? 'Update required' : paused ? 'Bookings paused' : 'Service unavailable'}
          </LargeTitle>
          <Text style={[type.body, { color: colors.secondary, lineHeight: 24 }]}>
            {update
              ? 'Update ' + name + ' to keep using the app.'
              : paused
                ? name + ' has paused new bookings. You can still manage your rides in Activity.'
                : 'You can’t book with ' +
                  name +
                  ' in this app right now. Contact the fleet directly for help with a ride.'}
          </Text>
          {phone && <Message>{phone}</Message>}
          {check.failed && (
            <Message tone="error">
              Couldn’t check for changes. Check your connection and try again.
            </Message>
          )}
        </View>
      </Screen>
    </ThemeProvider>
  )
}
