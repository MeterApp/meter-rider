import { Redirect, router, Stack, useNavigation } from 'expo-router'
import { useEffect, useState } from 'react'
import { AppState, Text, View } from 'react-native'
import { useTrip } from '../src/booking'
import { address, type Status } from '../src/contracts'
import type { Review } from '../src/rides'
import { hasPush, usePermission } from '../src/notifications'
import { payBooking } from '../src/payments'
import { call, open, site, useOperation, useSession } from '../src/session'
import { report } from '../src/telemetry'
import { config } from '../src/auth'
import { colors } from '../src/colors'
import { type } from '../src/theme'
import { rideTitle } from '../src/trip'
import { canReviewBooking } from '../src/review'
import { useBookingReview } from '../src/useBookingReview'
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
  const [canceled, setCanceled] = useState(false)
  const { permission } = usePermission()
  const navigation = useNavigation()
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
  const state = canceled ? 'canceled' : ride?.trip_state && ride.trip_state !== 'unknown' ? ride.trip_state : (ride?.status ?? current?.status ?? '')
  const ended = ['completed', 'canceled'].includes(state)
  useBookingReview(
    !busy && !failed && !review && fleet.availability !== 'paused' &&
      canReviewBooking(current?.justOrdered, state, ride?.requires_payment_action),
  )
  // The rider lands here after ordering and waits for a driver, so it keeps itself up to date.
  useEffect(() => {
    if (ended) return
    const again = () => AppState.currentState === 'active' && navigation.isFocused() && retry((n) => n + 1)
    const timer = setInterval(again, 30000)
    const returned = AppState.addEventListener('change', again)
    return () => {
      clearInterval(timer)
      returned.remove()
    }
  }, [ended, navigation])
  const { points } = usePoints(current ? [current.pickup, ...(ride?.stops ?? []), current.dropoff].filter((p) => !!p).map(address) : [])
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
        // Stay on the ride, which now says so and offers to book it again.
        setCanceled(true)
      },
      'Check Activity for the latest ride status before trying again.',
    )
  }
  function pay() {
    void run(
      'payment_finished',
      async () => {
        const result = await payBooking(id)
        if (result === 'canceled') return false
        retry((n) => n + 1)
      },
      'Payment didn’t go through. Try again, or call dispatch.',
    )
  }
  const primary = !ended && ride?.requires_payment_action && config
    ? { label: 'Pay for ride', onPress: pay }
    : ride?.track_url && !canceled
      ? {
          label: ride.requires_payment_action ? 'Finish payment on Meter' : 'Track ride',
          onPress: () => void open(ride.track_url!),
        }
      : ended && current.dropoff
        ? { label: 'Rebook this ride', onPress: () => book({ again: current }) }
        : null
  const soon = Date.parse(current.scheduled_at) <= Date.now() + 60000
  const asap = ride?.is_asap ?? soon
  const when = new Date(current.scheduled_at).toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
  const { title, message } = rideTitle(state, asap, fleet.name)
  const map = current.dropoff && (
    <RouteMap points={points} caption={null} label={`Map of the route from ${address(current.pickup)} to ${address(current.dropoff)}`} />
  )
  return (
    <>
    <Stack.Screen options={map ? { title: '', headerTransparent: true, headerStyle: { backgroundColor: 'transparent' } } : {}} />
    <Screen header hero={map} footer={primary ? <Button busy={busy} busyLabel="Opening payment…" label={primary.label} onPress={primary.onPress} /> : undefined}>
      <View accessibilityLiveRegion="polite" style={{ gap: 6, paddingHorizontal: 4, paddingVertical: 8 }}>
        <Text accessibilityRole="header" style={[type.title, { color: colors.label }]}>{title}</Text>
        {(message || !config) && (
          <Text style={[type.body, { color: colors.secondary }]}>{config ? message : 'Preview · No driver is called.'}</Text>
        )}
      </View>
      <Card>
        <Detail label="Ride" value={current.ride_option?.name || fleet.name} />
        <Detail label="Pickup time" value={asap && !ended ? 'As soon as possible' : when} />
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
            onPress={() => router.navigate('/notifications')}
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
        <Row icon={{ ios: 'arrow.clockwise', android: 'refresh' }} title="Refresh status" chevron={false} onPress={() => retry((n) => n + 1)} />
        {fleet.phone ? <Row icon={{ ios: 'phone.fill', android: 'call' }} title="Call dispatch" chevron={false} onPress={() => call(fleet.phone!)} /> : null}
        {config ? <Row icon={{ ios: 'questionmark.circle', android: 'help' }} title="Get help" onPress={() => site(fleet, 'contact')} /> : null}
      </Card>
      {ride?.cancellation?.can_cancel && !failed && !ended && (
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
    </>
  )
}
