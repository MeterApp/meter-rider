import { Row, Spacer, Button, FieldGroup, Host, ListItem, Text } from '@expo/ui'
import { Redirect, router } from 'expo-router'
import { useEffect, useState } from 'react'
import { Alert } from 'react-native'
import { address, type Status } from '../src/contracts'
import type { Review } from '../src/rides'
import { call, open, site, useOperation, useSession } from '../src/session'
import { report } from '../src/telemetry'
import { config } from '../src/auth'

function amount(minor: number, currency: string) {
  const format = new Intl.NumberFormat(undefined, { style: 'currency', currency })
  return format.format(minor / 10 ** (format.resolvedOptions().maximumFractionDigits ?? 2))
}

export default function Details() {
  const { api, current, fleet } = useSession()
  const { busy, run } = useOperation()
  const [ride, setRide] = useState<Status>()
  const [failed, setFailed] = useState(false)
  const [attempt, retry] = useState(0)
  const [review, setReview] = useState<Review>()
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
  return (
    <Host style={{ flex: 1 }} seedColor={fleet.color}>
      <FieldGroup>
        <FieldGroup.Section title={current.ride_option?.name || fleet.name}>
          <ListItem supportingText={new Date(current.scheduled_at).toLocaleString()}>
            {(ride?.trip_state || current.status).replaceAll('_', ' ')}
          </ListItem>
          <ListItem supportingText="Pickup">{address(current.pickup)}</ListItem>
          {current.dropoff && (
            <ListItem supportingText="Destination">{address(current.dropoff)}</ListItem>
          )}
          {ride?.price && (
            <ListItem supportingText="Quoted price">
              {amount(ride.price.amount_minor, ride.price.currency)}
            </ListItem>
          )}
          {ride?.driver && (
            <ListItem
              supportingText={[car?.color, car?.make, car?.model, car?.license_plate]
                .filter(Boolean)
                .join(' ')}
            >
              {ride.driver.first_name || 'Assigned driver'}
            </ListItem>
          )}
          {ride?.tracking.pickup_eta && (
            <ListItem supportingText="Estimated pickup">
              {new Date(ride.tracking.pickup_eta).toLocaleTimeString()}
            </ListItem>
          )}
          {failed && <Text>Unable to refresh. Details may be out of date.</Text>}
          <Row>
            <Spacer />
            <Button variant="text" label="Refresh status" onPress={() => retry(attempt + 1)} />
            <Spacer />
          </Row>
        </FieldGroup.Section>
        {ride?.track_url && (
          <Row>
            <Spacer />
            <Button
              label={
                ride.requires_payment_action ? 'Finish payment on Meter' : 'Track ride on Meter'
              }
              onPress={() => void open(ride.track_url!)}
            />
            <Spacer />
          </Row>
        )}
        {ride?.receipt_url && (
          <Row>
            <Spacer />
            <Button label="View receipt" onPress={() => void open(ride.receipt_url!)} />
            <Spacer />
          </Row>
        )}
        {ride?.tip_url && (
          <Row>
            <Spacer />
            <Button label="Add a tip" onPress={() => void open(ride.tip_url!)} />
            <Spacer />
          </Row>
        )}
        {['completed', 'canceled'].includes(ride?.status ?? current.status) && current.dropoff && (
          <Row>
            <Spacer />
            <Button label="Rebook" onPress={() => router.push('/plan?mode=again')} />
            <Spacer />
          </Row>
        )}
        {fleet.phone && (
          <Row>
            <Spacer />
            <Button variant="text" label="Call dispatch" onPress={() => call(fleet.phone!)} />
            <Spacer />
          </Row>
        )}
        {config && (
          <Row>
            <Spacer />
            <Button variant="text" label="Get help" onPress={() => site(fleet, 'contact')} />
            <Spacer />
          </Row>
        )}
        {ride?.cancellation?.can_cancel && !failed && (
          <FieldGroup.Section title="Cancellation">
            {review && (
              <>
                <Text>
                  {!canConfirm
                    ? 'Fee unavailable. Contact dispatch.'
                    : fee === 0
                      ? 'No cancellation fee'
                      : 'Cancellation fee ' + amount(fee, currency!)}
                </Text>
                {review.preview.proposal?.notes?.map((n, i) => (
                  <Text key={i}>{n.text}</Text>
                ))}
                <Row>
                  <Spacer />
                  <Button
                    variant="text"
                    label="Keep ride"
                    disabled={busy}
                    onPress={() => setReview(undefined)}
                  />
                  <Spacer />
                </Row>
              </>
            )}
            <Row>
              <Spacer />
              <Button
                variant="outlined"
                disabled={busy || (!!review && !canConfirm)}
                label={review ? 'Confirm cancellation' : 'Review cancellation'}
                onPress={cancel}
              />
              <Spacer />
            </Row>
          </FieldGroup.Section>
        )}
      </FieldGroup>
    </Host>
  )
}
