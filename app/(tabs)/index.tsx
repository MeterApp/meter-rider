import { Row, Spacer, Button, FieldGroup, Host, ListItem, Text } from '@expo/ui'
import { router } from 'expo-router'
import { Image } from 'react-native'
import { config } from '../../src/auth'
import { call, useSession } from '../../src/session'

export default function Home() {
  const { fleet, places } = useSession()
  return (
    <Host style={{ flex: 1 }} seedColor={fleet.color}>
      <FieldGroup>
        <FieldGroup.Section>
          <ListItem
            leading={
              fleet.logo ? (
                <Image
                  source={{ uri: fleet.logo }}
                  style={{ width: 48, height: 48 }}
                  resizeMode="contain"
                />
              ) : undefined
            }
            supportingText={!config ? 'Preview · No real rides' : undefined}
          >
            <Text textStyle={{ fontSize: 28, fontWeight: 'bold' }}>{fleet.name}</Text>
          </ListItem>
          <Row>
            <Spacer />
            <Button testID="plan" label="Where to?" onPress={() => router.push('/plan')} />
            <Spacer />
          </Row>
        </FieldGroup.Section>
        <FieldGroup.Section title="Saved places">
          {places.map((address, i) => (
            <ListItem
              key={address}
              onPress={() => router.push({ pathname: '/plan', params: { saved: String(i) } })}
            >
              {address}
            </ListItem>
          ))}
          <Row>
            <Spacer />
            <Button
              label={places.length ? 'Edit saved places' : 'Save a place'}
              variant="text"
              onPress={() => router.push('/places')}
            />
            <Spacer />
          </Row>
        </FieldGroup.Section>
        <FieldGroup.Section title="Services">
          <ListItem onPress={() => router.push('/plan')} supportingText="Pick up now">
            Get a ride
          </ListItem>
          <ListItem
            onPress={() => router.push('/plan?mode=later')}
            supportingText="Choose a date and time"
          >
            Reserve for later
          </ListItem>
          <ListItem onPress={() => router.navigate('/services')}>All services</ListItem>
        </FieldGroup.Section>
        {fleet.phone && (
          <Row>
            <Spacer />
            <Button variant="text" label="Call dispatch" onPress={() => call(fleet.phone!)} />
            <Spacer />
          </Row>
        )}
      </FieldGroup>
    </Host>
  )
}
