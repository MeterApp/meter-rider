import {
  Row,
  Spacer,
  Button,
  FieldGroup,
  Host,
  ListItem,
  Picker,
  RNHostView,
  Switch,
  Text,
  TextInput,
  useNativeState,
} from '@expo/ui'
import DateTimePicker from '@expo/ui/community/datetime-picker'
import { router, useLocalSearchParams, Stack } from 'expo-router'
import * as Location from 'expo-location'
import { useState } from 'react'
import { Alert, Platform } from 'react-native'
import { config } from '../src/auth'
import { address, type Estimate } from '../src/contracts'
import type { Review, Route } from '../src/rides'
import { open, site, useOperation, useSession } from '../src/session'
import { track } from '../src/telemetry'

export default function Plan() {
  const { fleet, note, api, places, current } = useSession()
  const { mode, saved } = useLocalSearchParams<{ mode?: string; saved?: string }>()
  const quote = mode === 'quote'
  const pickup = useNativeState(
    mode === 'again' && current ? address(current.pickup) : config ? '' : '25 Kent Ave, Brooklyn',
  )
  const destination = useNativeState(
    mode === 'again' && current
      ? address(current.dropoff)
      : (places[Number(saved)] ?? (config ? '' : 'Newark Liberty International Airport')),
  )
  const stop = useNativeState('')
  const notes = useNativeState(quote ? '' : note)
  const promo = useNativeState('')
  const [later, schedule] = useState(mode === 'later')
  const [when, setTime] = useState(() => new Date(Date.now() + 3600000))
  const [picker, show] = useState<'date' | 'time'>()
  const [count, setCount] = useState(1)
  const [metered, setMetered] = useState(false)
  const [choices, setChoices] = useState<{ estimate: Estimate; route: Route }>()
  const [review, setReview] = useState<Review>()
  const [outcome, finish] = useState<{
    title: string
    link?: { label: string; url: string } | null
  }>()
  const { busy, run } = useOperation()
  function locate() {
    void run(
      'location_requested',
      async () => {
        if ((await Location.requestForegroundPermissionsAsync()).status !== 'granted') {
          Alert.alert('Enter your pickup instead', 'You can book without location access.')
          return
        }
        const { coords } = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.High,
        })
        const [result] = await Location.reverseGeocodeAsync(coords)
        const label =
          result?.formattedAddress ||
          [result?.streetNumber, result?.street, result?.city, result?.region]
            .filter(Boolean)
            .join(' ')
        if (!label) throw Error('Missing address')
        pickup.set(label)
      },
      'Couldn’t find your address. Enter it manually.',
    )
  }
  function prices() {
    const from = pickup.get().trim(),
      to = destination.get().trim(),
      via = stop.get().trim()
    if (from.length < 3 || to.length < 3 || from === to || (via && via.length < 3))
      return Alert.alert(
        'Check your route',
        'Enter distinct pickup and destination addresses, including the city.',
      )
    if (later && when.getTime() <= Date.now()) return Alert.alert('Choose a future pickup time')
    const route: Route = {
      pickup: from,
      dropoff: to,
      passengers: count,
      stops: via ? [via] : undefined,
      pickup_time: later ? when.toISOString() : undefined,
      service_type: metered ? 'METERED' : undefined,
    }
    void run(
      'prices_loaded',
      async () => {
        const estimate = await api.prices(route)
        setChoices({ route, estimate })
      },
      'Check your addresses, pickup time and service area. If this continues, sign in again or contact the fleet.',
    )
  }
  function prepare(id: string) {
    if (!choices) return
    void run(
      'review_opened',
      async () => {
        const preview = await api.prepare(
          {
            ...choices.route,
            ride_option_id: id,
            notes: notes.get().trim() || undefined,
            promo_code: promo.get().trim() || undefined,
          },
          quote,
        )
        setReview(preview)
      },
      'Check the route and time. Some prepaid rides do not support promo codes here. No request was sent to dispatch.',
    )
  }
  function confirm() {
    if (!review) return
    void run(
      quote ? 'quote_requested' : 'ride_requested',
      async () => {
        try {
          const result = await api.confirm(review)
          if ('ride_request' in result && result.ride_request) {
            const ride = result.ride_request
            const checkout = ride.next_step === 'send_checkout_link'
            const title = checkout
              ? 'Finish checkout to book your ride'
              : ride.next_step === 'finish_payment'
                ? 'Payment required for your ride'
                : config
                  ? 'Ride requested'
                  : 'Preview ride added to Activity'
            finish({ title, link: ride.action_link })
            if (checkout && ride.action_link) {
              track('checkout_opened')
              await open(ride.action_link.url)
            }
          } else if ('quote_request' in result && result.quote_request) {
            finish({
              title: config ? 'Quote requested' : 'Preview quote complete',
              link: result.quote_request.action_link,
            })
          } else throw Error('Check activity')
        } catch (error) {
          finish({ title: 'Check ' + (quote ? 'My quotes' : 'Activity') + ' before trying again.' })
          throw error
        }
      },
      'We couldn’t verify the result. Check your account before making another request.',
    )
  }
  return (
    <>
      <Stack.Screen
        options={{
          title: outcome
            ? 'Request status'
            : review
              ? 'Review'
              : choices
                ? 'Choose a ride'
                : quote
                  ? 'Get a quote'
                  : 'Plan your ride',
          gestureEnabled: !busy,
          headerBackVisible: !busy,
        }}
      />
      <Host style={{ flex: 1 }} seedColor={fleet.color}>
        <FieldGroup key={outcome ? 'done' : review ? 'review' : choices ? 'choose' : 'plan'}>
          {!config && <Text>Preview · No payment or dispatch</Text>}
          {outcome ? (
            <FieldGroup.Section title={fleet.name}>
              <Text textStyle={{ fontSize: 22, fontWeight: 'bold' }}>{outcome.title}</Text>
              {outcome.link && (
                <Row>
                  <Spacer />
                  <Button label={outcome.link.label} onPress={() => void open(outcome.link!.url)} />
                  <Spacer />
                </Row>
              )}
              <Row>
                <Spacer />
                <Button
                  variant="outlined"
                  label={quote ? 'Account' : 'View activity'}
                  onPress={() => router.dismissTo(quote ? '/account' : '/activity')}
                />
                <Spacer />
              </Row>
            </FieldGroup.Section>
          ) : review ? (
            <FieldGroup.Section title={quote ? 'Review quote request' : 'Review ride'}>
              {review.preview.changes
                .filter((c) => c.field !== 'booking')
                .map((c) => (
                  <ListItem
                    key={c.field}
                    supportingText={
                      c.field.charAt(0).toUpperCase() + c.field.slice(1).replaceAll('_', ' ')
                    }
                  >
                    {c.field === 'pickup_time' && c.to !== 'asap'
                      ? new Date(String(c.to)).toLocaleString()
                      : c.to === 'asap'
                        ? 'Now'
                        : String(c.to)}
                  </ListItem>
                ))}
              {!!review.args.notes && (
                <ListItem supportingText="Driver note">{String(review.args.notes)}</ListItem>
              )}
              {!!review.args.promo_code && (
                <ListItem supportingText="Promo code">{String(review.args.promo_code)}</ListItem>
              )}
              {review.preview.proposal?.notes?.map((n, i) => (
                <Text key={i}>{n.text}</Text>
              ))}
              <Row>
                <Spacer />
                <Button
                  disabled={busy}
                  label={
                    busy
                      ? 'Sending…'
                      : quote
                        ? 'Request quote'
                        : !config
                          ? 'Confirm preview ride'
                          : review.preview.proposal?.notes?.some((n) => n.code === 'meter_checkout')
                            ? 'Continue to checkout'
                            : 'Request ride'
                  }
                  onPress={confirm}
                />
                <Spacer />
              </Row>
              <Row>
                <Spacer />
                <Button
                  disabled={busy}
                  variant="text"
                  label="Change selection"
                  onPress={() => setReview(undefined)}
                />
                <Spacer />
              </Row>
            </FieldGroup.Section>
          ) : choices ? (
            <>
              <FieldGroup.Section title="Your route">
                <ListItem supportingText="Pickup">{address(choices.estimate.pickup)}</ListItem>
                <ListItem supportingText="Destination">
                  {address(choices.estimate.dropoff)}
                </ListItem>
                <Row>
                  <Spacer />
                  <Button
                    label="Edit ride"
                    variant="text"
                    disabled={busy}
                    onPress={() => setChoices(undefined)}
                  />
                  <Spacer />
                </Row>
              </FieldGroup.Section>
              <FieldGroup.Section title={quote ? 'Message to fleet' : 'Trip details'}>
                <TextInput
                  value={notes}
                  placeholder={quote ? 'Special request' : 'Note for driver'}
                  maxLength={500}
                />
                {!quote && config && (
                  <TextInput
                    placeholder="Promo code"
                    value={promo}
                    maxLength={64}
                    autoCapitalize="characters"
                  />
                )}
              </FieldGroup.Section>
              <FieldGroup.Section title={busy ? 'Checking…' : 'Choose a ride'}>
                {choices.estimate.options.map((o) => (
                  <ListItem
                    key={o.ride_option_id}
                    supportingText={[
                      o.capacity ? o.capacity + ' seats' : '',
                      o.price.mode,
                      o.price.disclosure,
                      o.bookable_here ? 'Tap to review' : 'Available on Meter',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                    trailing={o.price.display}
                    onPress={() =>
                      o.bookable_here ? prepare(o.ride_option_id) : site(fleet, 'booking')
                    }
                  >
                    {o.name}
                  </ListItem>
                ))}
                {!choices.estimate.options.length && (
                  <Text>No rides available. Try a different time or fewer passengers.</Text>
                )}
              </FieldGroup.Section>
            </>
          ) : (
            <>
              <FieldGroup.Section title={quote ? 'Request a quote' : 'Your route'}>
                <TextInput
                  value={pickup}
                  placeholder="Pickup address, city"
                  accessibilityLabel="Pickup"
                  maxLength={300}
                />
                {config && (
                  <Row>
                    <Spacer />
                    <Button
                      variant="text"
                      label="Use my current location"
                      disabled={busy}
                      onPress={locate}
                    />
                    <Spacer />
                  </Row>
                )}
                <TextInput value={stop} placeholder="Stop (optional)" maxLength={300} />
                <TextInput
                  value={destination}
                  placeholder="Where to?"
                  accessibilityLabel="Destination"
                  maxLength={300}
                />
              </FieldGroup.Section>
              <FieldGroup.Section title="Pickup">
                <Switch label="Reserve for later" value={later} onValueChange={schedule} />
                {later && Platform.OS === 'ios' && (
                  <RNHostView matchContents={{ vertical: true }}>
                    <DateTimePicker
                      mode="datetime"
                      value={when}
                      minimumDate={new Date()}
                      accentColor={fleet.color}
                      onValueChange={(_, date) => setTime(date)}
                    />
                  </RNHostView>
                )}
                {later && Platform.OS === 'android' && (
                  <>
                    <ListItem onPress={() => show('date')}>{when.toLocaleDateString()}</ListItem>
                    <ListItem onPress={() => show('time')}>{when.toLocaleTimeString()}</ListItem>
                  </>
                )}
                <Picker
                  accessibilityLabel="Passengers"
                  appearance="menu"
                  selectedValue={count}
                  onValueChange={setCount}
                >
                  {Array.from({ length: 20 }, (_, i) => (
                    <Picker.Item
                      key={i}
                      value={i + 1}
                      label={i === 0 ? '1 passenger' : i + 1 + ' passengers'}
                    />
                  ))}
                </Picker>
                {fleet.rides.some((r) => r.service_type === 'METERED') && (
                  <Switch label="Metered ride" value={metered} onValueChange={setMetered} />
                )}
              </FieldGroup.Section>
              <Row>
                <Spacer />
                <Button
                  label={busy ? 'Checking…' : 'See prices'}
                  disabled={busy}
                  onPress={prices}
                />
                <Spacer />
              </Row>
              {picker && (
                <RNHostView matchContents>
                  <DateTimePicker
                    mode={picker}
                    value={when}
                    minimumDate={new Date()}
                    onDismiss={() => show(undefined)}
                    onValueChange={(_, date) => {
                      show(undefined)
                      setTime(date)
                    }}
                  />
                </RNHostView>
              )}
            </>
          )}
        </FieldGroup>
      </Host>
    </>
  )
}
