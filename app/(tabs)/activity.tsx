import { router, useFocusEffect } from 'expo-router'
import { useCallback, useState } from 'react'
import { ActivityIndicator, Text, View } from 'react-native'
import { useTrip } from '../../src/booking'
import { address, type Booking } from '../../src/contracts'
import { report, track } from '../../src/telemetry'
import { useSession } from '../../src/session'
import { colors } from '../../src/colors'
import { type } from '../../src/theme'
import { Button, Card, Chip, LargeTitle, Message, Row, Screen, useTheme } from '../../src/ui'

const ended = (b: Booking) => ['completed', 'canceled'].includes(b.status)
const label: Record<string, string> = {
  pending: 'Requested',
  confirmed: 'Confirmed',
  in_progress: 'On the way',
  completed: 'Completed',
  canceled: 'Canceled',
  pending_payment: 'Payment needed',
}

export default function Activity() {
  const { api, select } = useSession()
  const { book } = useTrip()
  const { fill: accent, onFill: onAccent } = useTheme()
  const [list, setList] = useState<Booking[]>()
  const [failed, setFailed] = useState(false)
  const [attempt, retry] = useState(0)
  useFocusEffect(
    useCallback(() => {
      let live = true
      setFailed(false)
      api
        .activity()
        .then((rows) => {
          if (live) {
            setList(rows)
            track('activity_loaded')
          }
        })
        .catch(() => {
          if (live) {
            setFailed(true)
            report('activity_loaded')
          }
        })
      return () => {
        live = false
      }
    }, [api, attempt]),
  )
  const openRide = (b: Booking, rebook = false) => {
    if (rebook) return book({ again: b })
    select(b)
    router.navigate('/details')
  }
  const upcoming = list?.filter((b) => !ended(b)) ?? []
  const past = list?.filter(ended) ?? []
  return (
    <Screen>
      <LargeTitle>Activity</LargeTitle>
      {failed && <Message tone="error">Couldn’t refresh rides. Check your connection or sign in again.</Message>}
      {!list && !failed && <ActivityIndicator color={colors.label} style={{ marginTop: 40 }} />}
      {list?.length === 0 && (
        <View style={{ alignItems: 'center', gap: 12, paddingVertical: 40 }}>
          <Text style={[type.headline, { color: colors.label }]}>No rides yet</Text>
          <Text style={[type.subhead, { color: colors.secondary }]}>Your trips with this fleet show up here.</Text>
          <Button variant="secondary" label="Plan a ride" onPress={() => book()} />
        </View>
      )}
      {upcoming.length > 0 && (
        <View style={{ gap: 8 }}>
          <Header>Upcoming</Header>
          {upcoming.map((b) => {
            const at = new Date(b.scheduled_at)
            return (
              <Card key={b.booking_id}>
                <Row
                  title={address(b.dropoff) || address(b.pickup) || 'Ride'}
                  subtitle={[label[b.status] ?? b.status, at.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }), b.ride_option?.name].filter(Boolean).join(' · ')}
                  onPress={() => openRide(b)}
                  trailing={
                    <View style={{ width: 48, borderRadius: 12, backgroundColor: accent, paddingVertical: 6, alignItems: 'center' }}>
                      <Text style={{ color: onAccent, fontSize: 12, fontWeight: '700' }}>
                        {at.toLocaleDateString([], { month: 'short' }).toUpperCase()}
                      </Text>
                      <Text style={{ color: onAccent, fontSize: 20, fontWeight: '800', lineHeight: 22 }}>{at.getDate()}</Text>
                    </View>
                  }
                />
              </Card>
            )
          })}
        </View>
      )}
      {past.length > 0 && (
        <View style={{ gap: 8 }}>
          <Header>Past</Header>
          <Card>
            {past.map((b) => (
              <Row
                key={b.booking_id}
                icon={{ ios: b.status === 'canceled' ? 'xmark' : 'car.fill', android: b.status === 'canceled' ? 'close' : 'local_taxi' }}
                title={address(b.dropoff) || address(b.pickup) || 'Ride'}
                subtitle={[new Date(b.scheduled_at).toLocaleDateString([], { month: 'short', day: 'numeric' }), b.ride_option?.name, b.status === 'canceled' && 'Canceled'].filter(Boolean).join(' · ')}
                onPress={() => openRide(b)}
                chevron={false}
                trailing={b.dropoff ? <Chip icon={{ ios: 'arrow.clockwise', android: 'refresh' }} label="Rebook" onPress={() => openRide(b, true)} /> : undefined}
              />
            ))}
          </Card>
        </View>
      )}
      {list && <Button variant="tertiary" label="Refresh" onPress={() => retry(attempt + 1)} />}
    </Screen>
  )
}

function Header({ children }: { children: string }) {
  return (
    <Text accessibilityRole="header" style={[type.footnote, { color: colors.secondary, textTransform: 'uppercase', marginHorizontal: 4 }]}>
      {children}
    </Text>
  )
}
