import { useFocusEffect } from 'expo-router'
import { useCallback, useState } from 'react'
import { ActivityIndicator, Alert, Share, Text, View } from 'react-native'
import { money, type Referral } from '../src/contracts'
import { date } from '../src/savings'
import { useSession } from '../src/session'
import { report, track } from '../src/telemetry'
import { colors } from '../src/colors'
import { type } from '../src/theme'
import { Button, Card, Detail, Icon, Message, Row, Screen, Section, useTheme } from '../src/ui'

const blocked: Record<string, string> = {
  shared_phone: 'No reward: you share a phone number',
  shared_card: 'No reward: you share a card',
  yearly_limit: 'No reward: you reached this year’s limit',
  program_off: 'No reward: referrals were paused',
  not_new_rider: 'No reward: they had ridden before',
}
function progress(invite: Referral['invites'][number]) {
  if (invite.status === 'rewarded') return 'You both got the reward'
  if (invite.status === 'first_ride_completed') return 'Reward on its way'
  if (invite.status === 'blocked') return blocked[invite.blocked_reason ?? ''] ?? 'No reward'
  return 'Waiting for their first ride'
}

/** The rider's invite code with this fleet, what both sides get, and each friend's progress. */
export default function ReferralScreen() {
  const { api, fleet } = useSession()
  const { accent } = useTheme()
  const [referral, setReferral] = useState<Referral | null>()
  const [failed, setFailed] = useState(false)
  useFocusEffect(
    useCallback(() => {
      let live = true
      setFailed(false)
      api
        .referral()
        .then((r) => live && setReferral(r))
        .catch(() => {
          if (!live) return
          setFailed(true)
          report('referral_shared')
        })
      return () => {
        live = false
      }
    }, [api]),
  )
  const terms = referral?.terms
  const reward = terms
    ? terms.discount_percentage + '% off ' + terms.rides + ' rides'
    : ''
  const cap = terms ? 'Up to ' + money(terms.max_discount_minor, terms.currency) + ' off each ride' : ''
  function invite() {
    if (!referral) return
    Share.share({
      message:
        'Get ' + reward + ' with ' + fleet.name + '. Use my code ' + referral.code + ' when you sign up: ' + referral.link,
    })
      .then((result) => result.action === Share.sharedAction && track('referral_shared'))
      .catch(() => Alert.alert('Unable to share'))
  }
  const live = referral?.program_on
  return (
    <Screen header footer={live ? <Button label="Invite friends" icon={{ ios: 'square.and.arrow.up', android: 'share' }} onPress={invite} /> : undefined}>
      {failed && <Message tone="error">Couldn’t load your invite code. Check your connection and try again.</Message>}
      {referral === undefined && !failed && <ActivityIndicator color={colors.label} style={{ marginTop: 40 }} />}
      {referral === null && <Message>{fleet.name} doesn’t offer referral rewards in the app yet.</Message>}
      {referral && !live && <Message>{fleet.name} isn’t running referral rewards right now.</Message>}
      {referral && terms && live && (
        <>
          <View style={{ gap: 10, marginHorizontal: 4 }}>
            <View style={{ width: 56, height: 56, borderRadius: 16, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name={{ ios: 'gift.fill', android: 'redeem' }} size={28} color={accent} />
            </View>
            <Text accessibilityRole="header" style={[type.title, { color: colors.label }]}>
              Give {terms.discount_percentage}%, get {terms.discount_percentage}%
            </Text>
            <Text style={[type.body, { color: colors.secondary, lineHeight: 23 }]}>
              When a friend new to {fleet.name} takes their first ride with your code, you both get {reward}.
            </Text>
          </View>
          <Card>
            <Row icon={{ ios: 'person.fill', android: 'person' }} title={'You get ' + reward} subtitle={cap + '. Lasts ' + terms.expiry_days + ' days.'} />
            <Row icon={{ ios: 'person.2.fill', android: 'group' }} title={'They get ' + reward} subtitle={cap + ', on their first rides.'} />
          </Card>
          <Card>
            <Detail label="Your code" value={referral.code} />
          </Card>
        </>
      )}
      {referral && (live || referral.invites.length > 0) && (
        <Section
          title="Your invites"
          footer={'You can earn ' + referral.yearly_reward_limit + ' rewards a year. ' + referral.rewards_this_year + ' so far.'}
        >
          {referral.invites.length ? (
            <Card>
              {referral.invites.map((invite, i) => (
                <Row
                  key={invite.signed_up_at + i}
                  icon={{ ios: invite.status === 'rewarded' ? 'checkmark.circle.fill' : 'person.crop.circle', android: invite.status === 'rewarded' ? 'check_circle' : 'account_circle' }}
                  title={'Friend joined ' + date(invite.signed_up_at)}
                  subtitle={progress(invite)}
                />
              ))}
            </Card>
          ) : (
            <Message>No one has used your code yet.</Message>
          )}
        </Section>
      )}
      {referral?.referred_by && (
        <Section title="Your own invite">
          <Card>
            <Row icon={{ ios: 'gift', android: 'redeem' }} title={'You joined ' + date(referral.referred_by.signed_up_at)} subtitle={progress(referral.referred_by)} />
          </Card>
        </Section>
      )}
    </Screen>
  )
}
