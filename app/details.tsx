import { Redirect, router } from 'expo-router'
import { useEffect, useState } from 'react'
import { Alert, View } from 'react-native'
import { useTrip } from '../src/booking'
import { address, type Status } from '../src/contracts'
import type { Review } from '../src/rides'
import { hasPush, usePermission } from '../src/notifications'
import { payBooking } from '../src/payments'
import { call, open, site, useOperation, useSession } from '../src/session'
import { report } from '../src/telemetry'
import { config } from '../src/auth'
import { radius } from '../src/theme'
import { RouteMap } from '../src/map'
import { usePoints } from '../src/where'
import { Button, Card, Detail, Message, Row, Screen, Section } from '../src/ui'

function amount(minor: number, currency: string) {
  const format = new Intl.NumberFormat(undefined, { style: 'currency', currency })
  return format.format(minor / 10 ** (format.resolvedOptions().maximumFractionDigits ?? 2))
}

export default function Details() {
  const { api, current, fleet } = useSession()
  const { book } = useTrip()
  const { busy, run } = useOperation()
  const [ride, setRide] = useState<Status>()
  const [failed, setFailed] = useState(false)
  const [attempt, retry] = useState(0)
  const [review, setReview] = useState<Review>()
  const { permission } = usePermission()
  useEffect(() => {
    let active = true
    if (current)
      api
        .status(current.booking_id)
        .then((r) => {
          if (active) {
            setRide(r)
            setFailed(false)
          }
        })
        .catch(() => {
          if (active) {
            setFailed(true)
            report('activity_loaded')
          }
        })
    return () => {
      active = false
    }
  }, [api, current, attempt])
  const { points, looking } = usePoints(current ? [current.pickup, ...(ride?.stops ?? []), current.dropoff].filter((p) => !!p).map(address) : [])
  if (!current) return <Redirect href="/activity" />
  const id = current.booking_id
  const car = ride?.driver?.vehicle
  const currency = ride?.cancellation?.currency || ride?.price?.currency
  const fee = review?.preview.changes.find((c) => c.field === 'cancellation_fee_unit_amount')?.to
  const canConfirm = typeof fee === 'number' && (fee === 0 || !!currency)
  function cancel() {
    void run(
      review ? 'ride_cancelled' : 'review_opened',
      async () => {
        if (!review) {
          setReview(await api.cancel(id))
          return
        }
        setReview(undefined)
        const result = await api.confirm(review)
        if (!('booking_action' in result) || result.booking_action?.booking_id !== id)
          throw Error('Unverified')
        Alert.alert('Ride canceled')
        router.back()
      },
      'Check Activity for the latest ride status before trying again.',
    )
  }
  const ended = ['completed', 'canceled'].includes(ride?.status ?? current.status)
  function pay() {
    void run(
      'payment_finished',
      async () => {
        const result = await payBooking(id)
        if (result === 'canceled') return false
        retry(attempt + 1)
      },
      'Payment didn’t go through. Try again, or call dispatch.',
    )
  }
  const primary = ride?.requires_payment_action && config
    ? { label: 'Pay for ride', onPress: pay }
    : ride?.track_url
      ? {
          label: ride.requires_payment_action ? 'Finish payment on Meter' : 'Track ride',
          onPress: () => void open(ride.track_url!),
        }
      : ended && current.dropoff
        ? { label: 'Rebook this ride', onPress: () => book({ again: current }) }
        : null
  const state = (ride?.trip_state || current.status).replaceAll('_', ' ')
  return (
    <Screen header footer={primary ? <Button busy={busy} busyLabel="Opening payment…" label={primary.label} onPress={primary.onPress} /> : undefined}>
      {/* Holds the map's place while the phone looks up the addresses, so nothing below it moves. */}
      {current.dropoff && (points || looking) && (
        <View style={{ height: 240, borderRadius: radius.card, overflow: 'hidden' }}>
          <RouteMap under={0} points={points} caption={null} label={`Map of the route from ${address(current.pickup)} to ${address(current.dropoff)}`} />
        </View>
      )}
      <Card>
        <Detail label={current.ride_option?.name || fleet.name} value={state.charAt(0).toUpperCase() + state.slice(1)} />
        <Detail label="Pickup time" value={new Date(current.scheduled_at).toLocaleString()} />
        <Detail label="Pickup" value={address(current.pickup)} />
        {current.dropoff ? <Detail label="Destination" value={address(current.dropoff)} /> : null}
        {ride?.price ? <Detail label="Quoted price" value={amount(ride.price.amount_minor, ride.price.currency)} /> : null}
        {ride?.tracking.pickup_eta ? (
          <Detail label="Estimated pickup" value={new Date(ride.tracking.pickup_eta).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })} />
        ) : null}
      </Card>
      {hasPush && permission === 'ask' && !ended && (
        <Card>
          <Row
            icon={{ ios: 'bell', android: 'notifications' }}
            title="Know when your car is here"
            subtitle="Turn on notifications for this ride"
            onPress={() => router.push('/notifications')}
          />
        </Card>
      )}
      {ride?.driver && (
        <Section title="Driver">
          <Card>
            <Row
              icon={{ ios: 'person.fill', android: 'person' }}
              title={ride.driver.first_name || 'Assigned driver'}
              subtitle={[car?.color, car?.make, car?.model, car?.license_plate].filter(Boolean).join(' ') || null}
            />
          </Card>
        </Section>
      )}
      {failed && <Message tone="error">Unable to refresh. Details may be out of date.</Message>}
      {(ride?.receipt_url || ride?.tip_url) && (
        <Card>
          {ride?.receipt_url ? (
            <Row icon={{ ios: 'doc.plaintext', android: 'receipt_long' }} title="View receipt" onPress={() => void open(ride.receipt_url!)} />
          ) : null}
          {ride?.tip_url ? (
            <Row icon={{ ios: 'heart', android: 'favorite' }} title="Add a tip" onPress={() => void open(ride.tip_url!)} />
          ) : null}
        </Card>
      )}
      <Card>
        <Row icon={{ ios: 'arrow.clockwise', android: 'refresh' }} title="Refresh status" chevron={false} onPress={() => retry(attempt + 1)} />
        {fleet.phone ? <Row icon={{ ios: 'phone.fill', android: 'call' }} title="Call dispatch" chevron={false} onPress={() => call(fleet.phone!)} /> : null}
        {config ? <Row icon={{ ios: 'questionmark.circle', android: 'help' }} title="Get help" onPress={() => site(fleet, 'contact')} /> : null}
      </Card>
      {ride?.cancellation?.can_cancel && !failed && (
        <Section
          title={review ? 'Cancel this ride?' : undefined}
          footer={review ? review.preview.proposal?.notes?.map((n) => n.text).join(' ') : undefined}
        >
          {review && (
            <Message>
              {!canConfirm
                ? 'Fee unavailable. Contact dispatch.'
                : fee === 0
                  ? 'No cancellation fee.'
                  : 'Cancellation fee ' + amount(fee, currency!) + '.'}
            </Message>
          )}
          <Button
            variant="destructive"
            busy={busy}
            disabled={!!review && !canConfirm}
            label={review ? 'Confirm cancellation' : 'Cancel ride'}
            onPress={cancel}
          />
          {review && <Button variant="tertiary" label="Keep ride" disabled={busy} onPress={() => setReview(undefined)} />}
        </Section>
      )}
    </Screen>
  )
}
