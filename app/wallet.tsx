import { router, useFocusEffect } from 'expo-router'
import { useCallback, useState } from 'react'
import { ActivityIndicator, Text, View } from 'react-native'
import { money, type Wallet } from '../src/contracts'
import { openWallet } from '../src/payments'
import { activityRow, date, offerTerms, voucherTerms } from '../src/savings'
import { config } from '../src/auth'
import { useOperation, useSession } from '../src/session'
import { report, track } from '../src/telemetry'
import { colors } from '../src/colors'
import { type } from '../src/theme'
import { Button, Card, Message, Row, Screen, Section, Toggle } from '../src/ui'

export default function WalletScreen() {
  const { api, fleet } = useSession()
  const [wallet, setWallet] = useState<Wallet | null>()
  const [failed, setFailed] = useState(false)
  const { busy, run } = useOperation()
  useFocusEffect(
    useCallback(() => {
      let live = true
      setFailed(false)
      api
        .wallet()
        .then((w) => {
          if (!live) return
          setWallet(w)
          track('wallet_loaded')
        })
        .catch(() => {
          if (!live) return
          setFailed(true)
          report('wallet_loaded')
        })
      return () => {
        live = false
      }
    }, [api]),
  )
  function useCredit(on: boolean) {
    void run(
      'settings',
      async () => {
        await api.useCredit(on)
        setWallet((w) => w && { ...w, use_credit_on_rides: on })
      },
      'Couldn’t change this setting. Try again.',
    )
  }
  function payments() {
    void run(
      'wallet_opened',
      async () => {
        if ((await openWallet()) === 'canceled') return false
      },
      'Couldn’t open your payment methods. Try again.',
    )
  }
  const currency = wallet?.currency ?? null
  return (
    <Screen
      header
      footer={wallet ? <Button label="Add a code" onPress={() => router.navigate('/redeem')} /> : undefined}
    >
      {config && (
        <Section title="Payment" footer="The method you save becomes your Meter default across fleets. You authorize holds and charges for rides you confirm under the terms shown at booking.">
          <Card>
            <Row
              icon={{ ios: 'creditcard', android: 'credit_card' }}
              title="Payment methods"
              subtitle={busy ? 'Please wait…' : 'Add or manage a payment method with Stripe'}
              onPress={busy ? undefined : payments}
            />
          </Card>
        </Section>
      )}
      {failed && <Message tone="error">Couldn’t load your wallet. Check your connection and try again.</Message>}
      {wallet === undefined && !failed && <ActivityIndicator color={colors.label} style={{ marginTop: 40 }} />}
      {wallet === null && (
        <Message>{fleet.name} doesn’t offer credit or codes in the app yet.</Message>
      )}
      {wallet && (
        <>
          <View style={{ gap: 4, marginHorizontal: 4 }}>
            <Text style={[type.subhead, { color: colors.secondary }]}>Credit with {fleet.name}</Text>
            <Text
              accessibilityRole="header"
              style={{ color: colors.label, fontSize: 52, fontWeight: '700', letterSpacing: -1, fontVariant: ['tabular-nums'] }}
            >
              {money(wallet.balance.total_minor, currency)}
            </Text>
            {wallet.expiring[0] && (
              <Text style={[type.subhead, { color: colors.warning }]}>
                {money(wallet.expiring[0].amount_minor, currency)} expires {date(wallet.expiring[0].expires_at)}
              </Text>
            )}
          </View>
          <Section footer="Credit comes from the fleet: refunds, support and promotions. It only works on rides with this fleet.">
            <Card>
              <Row title="Promo credit" subtitle="Used first" trailing={money(wallet.balance.promo_minor, currency)} />
              <Row title="Fleet credit" subtitle="From refunds and support" trailing={money(wallet.balance.credit_minor, currency)} />
              <Toggle
                title="Use credit on rides"
                subtitle="Pays before your card"
                value={wallet.use_credit_on_rides}
                disabled={busy}
                onChange={useCredit}
              />
            </Card>
          </Section>
          <Section title="Offers" footer={wallet.offers.length ? 'One offer works per ride. The one that saves the most is used, and you can switch it off at checkout.' : undefined}>
            {wallet.offers.length ? (
              <Card>
                {wallet.offers.map((o) => (
                  <Row
                    key={o.offer_id}
                    icon={{ ios: o.source === 'referral_reward' ? 'gift' : 'tag', android: o.source === 'referral_reward' ? 'redeem' : 'sell' }}
                    title={o.label}
                    subtitle={offerTerms(o)}
                    lines={3}
                  />
                ))}
              </Card>
            ) : (
              <Message>No offers right now. Add a code to save one here.</Message>
            )}
          </Section>
          <Section title="Vouchers">
            {wallet.vouchers.length ? (
              <Card>
                {wallet.vouchers.map((v) => (
                  <Row
                    key={v.voucher_id}
                    icon={{ ios: 'ticket', android: 'confirmation_number' }}
                    title={'Paid by ' + v.organization_name}
                    subtitle={voucherTerms(v)}
                    lines={4}
                  />
                ))}
              </Card>
            ) : (
              <Message>Employers, hotels and event hosts can send you a voucher code that pays for set rides.</Message>
            )}
          </Section>
          <Card>
            <Row icon={{ ios: 'gift', android: 'redeem' }} title="Invite friends" subtitle="You both get a discount on rides" onPress={() => router.navigate('/referral')} />
          </Card>
          {wallet.activity.length > 0 && (
            <Section title="Activity">
              <Card>
                {wallet.activity.map((entry) => {
                  const row = activityRow(entry, fleet.name)
                  return <Row key={entry.id} title={row.title} subtitle={row.subtitle} trailing={row.amount} />
                })}
              </Card>
            </Section>
          )}
        </>
      )}
    </Screen>
  )
}
