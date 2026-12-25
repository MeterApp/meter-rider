import { router } from 'expo-router'
import { useState } from 'react'
import { Text, View } from 'react-native'
import { money } from '../src/contracts'
import type { Review } from '../src/rides'
import { offerTerms, voucherTerms } from '../src/savings'
import { useOperation, useSession } from '../src/session'
import { colors } from '../src/colors'
import { type } from '../src/theme'
import { Button, Card, Field, Message, Row, Screen, Section } from '../src/ui'

/** Add an offer, voucher or friend's code: preview what it adds, then confirm. */
export default function Redeem() {
  const { api } = useSession()
  const [code, setCode] = useState('')
  const [review, setReview] = useState<Review>()
  const [added, setAdded] = useState(false)
  const { busy, run } = useOperation()
  const found = review && 'redemption' in review.preview ? review.preview.redemption : null
  function check() {
    void run(
      'code_redeemed',
      async () => {
        setReview(await api.redeem(code))
        return false
      },
      'Couldn’t check that code. Try again.',
    )
  }
  function add() {
    if (!review) return
    void run(
      'code_redeemed',
      async () => {
        await api.confirm(review)
        setAdded(true)
      },
      'Couldn’t add that code. Check your wallet before trying again.',
    )
  }
  const valid = code.trim().length >= 2
  return (
    <Screen
      header
      footer={
        added ? (
          <Button label="Back to wallet" onPress={() => router.dismissTo('/wallet')} />
        ) : found ? (
          <>
            <Button label={found.kind === 'referral' ? 'Use invite code' : 'Add to wallet'} busy={busy} busyLabel="Adding…" onPress={add} />
            <Button variant="tertiary" label="Try another code" disabled={busy} onPress={() => setReview(undefined)} />
          </>
        ) : (
          <Button label="Check code" busy={busy} busyLabel="Checking…" disabled={!valid} onPress={check} />
        )
      }
    >
      {!found && (
        <Section footer="Offer codes from the fleet, voucher codes from an employer or hotel, or a friend’s invite code.">
          <Card>
            <Field
              label="Code"
              placeholder="Enter a code"
              value={code}
              onChangeText={setCode}
              autoCapitalize="characters"
              autoCorrect={false}
              autoFocus
              maxLength={64}
              returnKeyType="go"
              onSubmitEditing={valid ? check : undefined}
            />
          </Card>
        </Section>
      )}
      {found && (
        <>
          <View style={{ alignItems: 'center', gap: 8, paddingTop: 16 }}>
            <Text style={[type.footnote, { color: colors.secondary, letterSpacing: 1 }]}>{found.code}</Text>
            <Text accessibilityRole="header" style={[type.title, { color: colors.label, textAlign: 'center' }]}>
              {added
                ? 'Added to your wallet'
                : found.kind === 'voucher'
                  ? 'A voucher for your rides'
                  : found.kind === 'referral'
                    ? 'A friend’s invite'
                    : 'An offer for your rides'}
            </Text>
          </View>
          <Card>
            {found.offer && <Row icon={{ ios: 'tag', android: 'sell' }} title={found.offer.label} subtitle={offerTerms(found.offer)} />}
            {found.voucher && (
              <Row icon={{ ios: 'ticket', android: 'confirmation_number' }} title={'Paid by ' + found.voucher.organization_name} subtitle={voucherTerms(found.voucher)} lines={4} />
            )}
            {found.referral && (
              <Row
                icon={{ ios: 'gift', android: 'redeem' }}
                title={found.referral.discount_percentage + '% off ' + found.referral.rides + ' rides'}
                subtitle={'Up to ' + money(found.referral.max_discount_minor, found.referral.currency) + ' off each, after your first completed ride. Your friend gets the same.'}
              />
            )}
          </Card>
          {added && found.kind !== 'referral' && <Message>It’s used automatically on rides it applies to. You can switch it off at checkout.</Message>}
        </>
      )}
    </Screen>
  )
}
