import { Row, Spacer, Button, FieldGroup, Host, ListItem, Text } from '@expo/ui'
import { router } from 'expo-router'
import { Alert, Share } from 'react-native'
import { config } from '../../src/auth'
import { origin } from '../../src/fleet'
import { site, useSession } from '../../src/session'

export default function Account() {
  const { fleet, logout, places, note } = useSession()
  return (
    <Host style={{ flex: 1 }} seedColor={fleet.color}>
      <FieldGroup>
        <Text textStyle={{ fontSize: 30, fontWeight: 'bold' }}>Account</Text>
        <FieldGroup.Section title={fleet.name}>
          {config && <ListItem onPress={() => site(fleet, 'profile')}>Rider profile</ListItem>}
          {config && (
            <ListItem onPress={() => site(fleet, 'profile/payment-methods')}>Wallet</ListItem>
          )}
          <ListItem
            onPress={() => router.push('/places')}
            supportingText={places.length + ' saved on this phone'}
          >
            Saved places
          </ListItem>
          <ListItem
            onPress={() => router.push('/preferences')}
            supportingText={note || 'Add a note for your driver'}
          >
            Pickup preferences
          </ListItem>
        </FieldGroup.Section>
        {config && (
          <FieldGroup.Section title="More">
            <ListItem onPress={() => site(fleet, 'quotes')}>My quotes</ListItem>
            <ListItem onPress={() => site(fleet, 'contact')}>Help and lost items</ListItem>
            <ListItem
              onPress={() =>
                void Share.share({
                  message: fleet.name + ' ' + origin + '/' + fleet.slug + '/booking',
                }).catch(() => Alert.alert('Unable to share'))
              }
            >
              Invite friends
            </ListItem>
          </FieldGroup.Section>
        )}
        <Row>
          <Spacer />
          <Button
            variant="outlined"
            label={config ? 'Sign out on this phone' : 'Exit preview'}
            onPress={() =>
              Alert.alert(
                'Clear this session?',
                'Saved places and preferences will be removed from this phone. Meter in your browser stays signed in.',
                [
                  { text: 'Keep session', style: 'cancel' },
                  { text: 'Continue', onPress: logout },
                ],
              )
            }
          />
          <Spacer />
        </Row>
      </FieldGroup>
    </Host>
  )
}
