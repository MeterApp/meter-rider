import { router } from 'expo-router'
import { Alert, Share } from 'react-native'
import { config } from '../../src/auth'
import { origin } from '../../src/fleet'
import { hasPush } from '../../src/notifications'
import { open, openPrivacyPolicy, site, useSession } from '../../src/session'
import { Button, Card, LargeTitle, Row, Screen, Section, Tile, Tiles } from '../../src/ui'

export default function Account() {
  const { fleet, logout, places, note } = useSession()
  return (
    <Screen>
      <LargeTitle>Account</LargeTitle>
      {config && (
        <Tiles>
          <Tile icon={{ ios: 'person.crop.circle', android: 'account_circle' }} label="Profile" onPress={() => site(fleet, 'profile')} />
          <Tile icon={{ ios: 'creditcard', android: 'credit_card' }} label="Payment" onPress={() => router.navigate('/wallet')} />
          <Tile icon={{ ios: 'doc.text', android: 'request_quote' }} label="My quotes" onPress={() => site(fleet, 'quotes')} />
          <Tile icon={{ ios: 'questionmark.circle', android: 'help' }} label="Help" onPress={() => site(fleet, 'contact')} />
        </Tiles>
      )}
      <Card>
        <Row
          icon={{ ios: 'wallet.pass', android: 'account_balance_wallet' }}
          title="Wallet"
          subtitle={config ? "Payment methods, credit and offers" : "Credit, offers and vouchers"}
          onPress={() => router.navigate('/wallet')}
        />
        <Row
          icon={{ ios: 'gift', android: 'redeem' }}
          title="Invite friends"
          subtitle="You both get a discount"
          onPress={() => router.navigate('/referral')}
        />
      </Card>
      <Section title="On this phone">
        <Card>
          <Row
            icon={{ ios: 'star', android: 'star' }}
            title="Saved places"
            subtitle={places.length ? places.length + ' saved' : 'None yet'}
            onPress={() => router.navigate('/places')}
          />
          <Row
            icon={{ ios: 'text.bubble', android: 'chat' }}
            title="Pickup preferences"
            subtitle={note || 'Add a note for your driver'}
            onPress={() => router.navigate('/preferences')}
          />
          {hasPush && (
            <Row
              icon={{ ios: 'bell', android: 'notifications' }}
              title="Notifications"
              subtitle="Trip updates and offers"
              onPress={() => router.navigate('/notifications')}
            />
          )}
        </Card>
      </Section>
      {config && (
        <Card>
          <Row
            icon={{ ios: 'square.and.arrow.up', android: 'share' }}
            title={'Share ' + fleet.name}
            subtitle="Send friends the booking link"
            onPress={() =>
              void Share.share({ message: fleet.name + ' ' + origin + '/' + fleet.slug + '/booking' }).catch(() =>
                Alert.alert('Unable to share'),
              )
            }
          />
        </Card>
      )}
      <Button variant="tertiary" label="Privacy policy" onPress={openPrivacyPolicy} />
      <Button
        variant="destructive"
        label={config ? 'Sign out on this phone' : 'Exit preview'}
        onPress={() =>
          Alert.alert(
            'Sign out on this phone?',
            'Saved places and preferences are removed from this phone. Meter in your browser stays signed in.',
            [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Sign out', style: 'destructive', onPress: logout },
            ],
          )
        }
      />
      {config && (
        <Button
          variant="destructive"
          label="Delete account"
          onPress={() =>
            Alert.alert(
              'Delete your Meter account?',
              'Your account works with every Meter fleet, not only ' + fleet.name + '. Meter opens in your browser to confirm.',
              [
                { text: 'Cancel', style: 'cancel' },
                {
                  text: 'Continue',
                  style: 'destructive',
                  onPress: () => void open(origin + '/app/account/delete_confirmation'),
                },
              ],
            )
          }
        />
      )}
    </Screen>
  )
}
