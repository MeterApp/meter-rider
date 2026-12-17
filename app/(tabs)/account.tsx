import { router } from 'expo-router'
import { Alert, Share } from 'react-native'
import { config } from '../../src/auth'
import { origin } from '../../src/fleet'
import { openWallet } from '../../src/payments'
import { site, useOperation, useSession } from '../../src/session'
import { Button, Card, LargeTitle, Row, Screen, Section, Tile, Tiles } from '../../src/ui'

export default function Account() {
  const { fleet, logout, places, note } = useSession()
  const { run } = useOperation()
  function wallet() {
    void run(
      'wallet_opened',
      async () => {
        if ((await openWallet()) === 'web') site(fleet, 'profile/payment-methods')
      },
      'Couldn’t open your wallet. Try again.',
    )
  }
  return (
    <Screen>
      <LargeTitle>Account</LargeTitle>
      {config && (
        <Tiles>
          <Tile icon={{ ios: 'person.crop.circle', android: 'account_circle' }} label="Profile" onPress={() => site(fleet, 'profile')} />
          <Tile icon={{ ios: 'creditcard', android: 'credit_card' }} label="Payment" onPress={wallet} />
          <Tile icon={{ ios: 'doc.text', android: 'request_quote' }} label="My quotes" onPress={() => site(fleet, 'quotes')} />
          <Tile icon={{ ios: 'questionmark.circle', android: 'help' }} label="Help" onPress={() => site(fleet, 'contact')} />
        </Tiles>
      )}
      <Card>
        <Row
          icon={{ ios: 'wallet.pass', android: 'account_balance_wallet' }}
          title="Wallet"
          subtitle="Credit, offers and vouchers"
          onPress={() => router.push('/wallet')}
        />
        <Row
          icon={{ ios: 'gift', android: 'redeem' }}
          title="Invite friends"
          subtitle="You both get a discount"
          onPress={() => router.push('/referral')}
        />
      </Card>
      <Section title="On this phone">
        <Card>
          <Row
            icon={{ ios: 'star', android: 'star' }}
            title="Saved places"
            subtitle={places.length ? places.length + ' saved' : 'None yet'}
            onPress={() => router.push('/places')}
          />
          <Row
            icon={{ ios: 'text.bubble', android: 'chat' }}
            title="Pickup preferences"
            subtitle={note || 'Add a note for your driver'}
            onPress={() => router.push('/preferences')}
          />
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
    </Screen>
  )
}
