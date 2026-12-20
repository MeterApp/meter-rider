import { BookingPause } from '../../src/ServiceNotice'
import { router } from 'expo-router'
import { Pressable, Text, View } from 'react-native'
import { config } from '../../src/auth'
import { call, useSession } from '../../src/session'
import { colors } from '../../src/colors'
import { type } from '../../src/theme'
import { Card, Chip, Icon, Logo, Message, Row, Screen, Section, Tile, Tiles } from '../../src/ui'

export default function Home() {
  const { fleet, places } = useSession()
  if (fleet.availability === 'paused') return <BookingPause />
  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Logo uri={fleet.logo} size={36} />
        <Text accessibilityRole="header" numberOfLines={1} style={[type.title, { color: colors.label, flex: 1 }]}>
          {fleet.name}
        </Text>
      </View>
      {!config && <Message>Preview · No driver is called and no payment is taken.</Message>}
      <Pressable
        testID="plan"
        accessibilityRole="button"
        accessibilityLabel="Where to?"
        onPress={() => router.push('/plan')}
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
          height: 56,
          paddingLeft: 18,
          paddingRight: 8,
          borderRadius: 28,
          backgroundColor: colors.surface,
          opacity: pressed ? 0.6 : 1,
        })}
      >
        <Icon name={{ ios: 'magnifyingglass', android: 'search' }} color={colors.secondary} />
        <Text style={{ flex: 1, color: colors.label, fontSize: 19, fontWeight: '600' }}>Where to?</Text>
        <Chip
          label="Later"
          icon={{ ios: 'calendar', android: 'calendar_month' }}
          accessibilityLabel="Reserve for later"
          onPress={() => router.push('/plan?mode=later')}
        />
      </Pressable>

      <Section title="Saved places">
        <Card>
          {places.map((address, i) => (
            <Row
              key={address}
              icon={{ ios: 'mappin', android: 'location_on' }}
              title={address.split(',')[0]!}
              subtitle={address.split(',').slice(1).join(',').trim() || null}
              onPress={() => router.push({ pathname: '/plan', params: { saved: String(i) } })}
            />
          ))}
          <Row
            accented
            chevron={false}
            icon={{ ios: places.length ? 'pencil' : 'plus', android: places.length ? 'edit' : 'add' }}
            title={places.length ? 'Edit saved places' : 'Save a place'}
            onPress={() => router.push('/places')}
          />
        </Card>
      </Section>

      <Section title="Services" action={{ label: 'See all', onPress: () => router.navigate('/services') }}>
        <Tiles>
          <Tile
            icon={{ ios: 'car.fill', android: 'local_taxi' }}
            label="Get a ride"
            onPress={() => router.push('/plan')}
          />
          <Tile
            icon={{ ios: 'calendar.badge.clock', android: 'event_upcoming' }}
            label="Reserve for later"
            onPress={() => router.push('/plan?mode=later')}
          />
          <Tile
            icon={{ ios: 'doc.text', android: 'request_quote' }}
            label="Get a quote"
            onPress={() => router.navigate('/services')}
          />
          {fleet.phone ? (
            <Tile
              icon={{ ios: 'phone.fill', android: 'call' }}
              label="Call dispatch"
              accented
              onPress={() => call(fleet.phone!)}
            />
          ) : (
            <Tile
              icon={{ ios: 'clock.arrow.circlepath', android: 'history' }}
              label="Your rides"
              onPress={() => router.navigate('/activity')}
            />
          )}
        </Tiles>
      </Section>
    </Screen>
  )
}
