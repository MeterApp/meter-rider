import { BookingPause } from '../../src/ServiceNotice'
import { router } from 'expo-router'
import { config } from '../../src/auth'
import { call, site, useOperation, useSession } from '../../src/session'
import { Card, LargeTitle, Row, Screen, Section } from '../../src/ui'

export default function Services() {
  const { fleet, api } = useSession()
  const { busy, run } = useOperation()
  function quote() {
    void run(
      'quote_opened',
      async () => {
        if (!config || (await api.supportsQuotes())) router.push('/plan?mode=quote')
        else site(fleet, 'quote')
      },
      'Could not load quote options. Try booking on the fleet website.',
    )
  }
  if (fleet.availability === 'paused') return <BookingPause />
  const hourly = fleet.rides.some((r) => r.service_type === 'TIME')
  return (
    <Screen>
      <LargeTitle>Services</LargeTitle>
      <Section title="Go anywhere">
        <Card>
          <Row icon={{ ios: 'car.fill', android: 'local_taxi' }} title="Ride now" subtitle="Pick up as soon as possible" onPress={() => router.push('/plan')} />
          <Row icon={{ ios: 'calendar.badge.clock', android: 'event_upcoming' }} title="Reserve for later" subtitle="Choose a date and time" onPress={() => router.push('/plan?mode=later')} />
          <Row icon={{ ios: 'doc.text', android: 'request_quote' }} title="Get a quote" subtitle={busy ? 'Checking…' : 'For trips that need a custom price'} onPress={busy ? undefined : quote} />
          {hourly ? (
            <Row icon={{ ios: 'hourglass', android: 'hourglass_top' }} title="By the hour" subtitle="Book on Meter" onPress={() => site(fleet, 'booking?bookingType=hourly')} />
          ) : null}
        </Card>
      </Section>
      {fleet.rides.length > 0 && (
        <Section title="Ride options">
          <Card>
            {fleet.rides.map((r) => (
              <Row
                key={r.id}
                icon={{ ios: r.capacity > 4 ? 'bus.fill' : 'car.fill', android: r.capacity > 4 ? 'airport_shuttle' : 'local_taxi' }}
                title={r.name}
                subtitle={r.capacity + ' seats'}
                onPress={() => (r.service_type === 'TIME' ? site(fleet, 'booking?bookingType=hourly') : router.push('/plan'))}
              />
            ))}
          </Card>
        </Section>
      )}
      {config && (
        <Section title={fleet.name}>
          <Card>
            <Row icon={{ ios: 'airplane', android: 'flight' }} title="Airport shuttles" subtitle="Routes and tickets on Meter" onPress={() => site(fleet, 'shuttle')} />
            <Row icon={{ ios: 'info.circle', android: 'info' }} title="About the service" onPress={() => site(fleet, 'services')} />
            {fleet.phone ? (
              <Row icon={{ ios: 'phone.fill', android: 'call' }} title="Call dispatch" subtitle={fleet.phone} onPress={() => call(fleet.phone!)} />
            ) : null}
          </Card>
        </Section>
      )}
    </Screen>
  )
}
