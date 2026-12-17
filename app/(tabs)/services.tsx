import { FieldGroup, Host, ListItem, Text } from '@expo/ui'
import { router } from 'expo-router'
import { config } from '../../src/auth'
import { call, site, useSession, useOperation } from '../../src/session'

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
  return (
    <Host style={{ flex: 1 }} seedColor={fleet.color}>
      <FieldGroup>
        <Text textStyle={{ fontSize: 30, fontWeight: 'bold' }}>Services</Text>
        <FieldGroup.Section title="Go anywhere">
          <ListItem onPress={() => router.push('/plan')}>Ride now</ListItem>
          <ListItem onPress={() => router.push('/plan?mode=later')}>Reserve for later</ListItem>
          <ListItem
            onPress={quote}
            supportingText={busy ? 'Checking availability…' : 'Review pricing and request a quote'}
          >
            Get a quote
          </ListItem>
          {fleet.rides.some((r) => r.service_type === 'TIME') && (
            <ListItem onPress={() => site(fleet, 'booking?bookingType=hourly')}>
              By the hour
            </ListItem>
          )}
        </FieldGroup.Section>
        {fleet.rides.length > 0 && (
          <FieldGroup.Section title="Ride options">
            {fleet.rides.map((r) => (
              <ListItem
                key={r.id}
                supportingText={r.capacity + ' seats'}
                onPress={() =>
                  r.service_type === 'TIME'
                    ? site(fleet, 'booking?bookingType=hourly')
                    : router.push('/plan')
                }
              >
                {r.name}
              </ListItem>
            ))}
          </FieldGroup.Section>
        )}
        {config && (
          <FieldGroup.Section title={fleet.name}>
            <ListItem
              onPress={() => site(fleet, 'shuttle')}
              supportingText="View routes and tickets on Meter"
            >
              Airport shuttles
            </ListItem>
            <ListItem onPress={() => site(fleet, 'services')}>Service information</ListItem>
            <ListItem onPress={() => site(fleet, 'booking')}>Book on the website</ListItem>
            {fleet.phone && (
              <ListItem supportingText={fleet.phone} onPress={() => call(fleet.phone!)}>
                Call dispatch
              </ListItem>
            )}
          </FieldGroup.Section>
        )}
      </FieldGroup>
    </Host>
  )
}
