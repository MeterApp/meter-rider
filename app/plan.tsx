import DateTimePicker from '@expo/ui/community/datetime-picker'
import { router, useLocalSearchParams, Stack } from 'expo-router'
import * as Location from 'expo-location'
import { useEffect, useRef, useState } from 'react'
import { Alert, Keyboard, Platform, Pressable, Text, View } from 'react-native'
import { config } from '../src/auth'
import { address, money, type Estimate, type Place, type Savings } from '../src/contracts'
import { locationLabel, Refusal, type Location as Spot, type Picks, type Review, type Route } from '../src/rides'
import { payBooking } from '../src/payments'
import { open, site, useOperation, useSession } from '../src/session'
import { track } from '../src/telemetry'
import { colors, radius, type } from '../src/theme'
import {
  Button,
  Card,
  Chip,
  Detail,
  Field,
  Icon,
  Message,
  Row,
  Screen,
  Section,
  Toggle,
  useTheme,
} from '../src/ui'

type Slot = 'pickup' | 'stop' | 'dropoff'

/** Suggestions for the field being typed in, after the rider pauses. */
function useSuggestions(query: string, active: boolean) {
  const { api } = useSession()
  const [list, setList] = useState<Place[]>([])
  useEffect(() => {
    if (!active || query.trim().length < 4) return setList([])
    let live = true
    const timer = setTimeout(() => {
      void api.places(query).then((places) => live && setList(places))
    }, 600)
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [api, query, active])
  return list
}

export default function Plan() {
  const { fleet, note, api, places, current } = useSession()
  const { accent } = useTheme()
  const { mode, saved } = useLocalSearchParams<{ mode?: string; saved?: string }>()
  const quote = mode === 'quote'
  const again = mode === 'again' && current
  const [spots, setSpots] = useState<Record<Slot, Spot>>({
    pickup: again ? address(current.pickup) : config ? '' : '25 Kent Ave, Brooklyn',
    stop: '',
    dropoff: again
      ? address(current.dropoff)
      : (places[Number(saved)] ?? (config ? '' : 'Newark Liberty International Airport')),
  })
  const [showStop, setShowStop] = useState(false)
  const [focus, setFocus] = useState<Slot>()
  const typed = focus ? spots[focus] : ''
  const suggestions = useSuggestions(typeof typed === 'string' ? typed : '', !!focus)
  const [notes, setNotes] = useState(quote ? '' : note)
  const [promo, setPromo] = useState('')
  const [later, schedule] = useState(mode === 'later')
  const [when, setTime] = useState(() => new Date(Date.now() + 3600000))
  const [picker, show] = useState<'date' | 'time'>()
  const [count, setCount] = useState(1)
  const [metered, setMetered] = useState(false)
  const [choices, setChoices] = useState<{ estimate: Estimate; route: Route }>()
  const [chosen, choose] = useState<string>()
  // Wallet savings to use: omitted keys take the best; null turns one off.
  const [picks, setPicks] = useState<Picks>({})
  // Whether the rider's credit pays for rides unless they switch it off here.
  const [creditOn, setCreditOn] = useState(true)
  const [review, setReview] = useState<Review>()
  const [outcome, finish] = useState<{
    title: string
    message: string
    link?: { label: string; url: string } | null
    /** A booked ride whose payment the rider finishes in the app. */
    bookingId?: string | null
  }>()
  const { busy, run } = useOperation()
  const set = (slot: Slot, value: Spot) => setSpots((s) => ({ ...s, [slot]: value }))
  const scroll = useRef(null)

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
        set('pickup', label)
      },
      'Couldn’t find your address. Enter it manually.',
    )
  }
  function prices() {
    const text = (s: Spot) => locationLabel(s).trim()
    const from = text(spots.pickup),
      to = text(spots.dropoff),
      via = text(spots.stop)
    if (from.length < 3 || to.length < 3 || from === to || (via && via.length < 3))
      return Alert.alert(
        'Check your route',
        'Enter distinct pickup and destination addresses, including the city.',
      )
    if (later && when.getTime() <= Date.now()) return Alert.alert('Choose a future pickup time')
    setFocus(undefined)
    const route: Route = {
      pickup: spots.pickup,
      dropoff: spots.dropoff,
      passengers: count,
      stops: via ? [spots.stop] : undefined,
      pickup_time: later ? when.toISOString() : undefined,
      service_type: metered ? 'METERED' : undefined,
    }
    void run(
      'prices_loaded',
      async () => {
        const [estimate, wallet] = await Promise.all([
          api.prices(route, quote ? undefined : picks),
          quote ? null : api.wallet().catch(() => null),
        ])
        if (wallet) setCreditOn(wallet.use_credit_on_rides)
        setChoices({ route, estimate })
        const first =
          estimate.options.find((o) => o.recommended && o.bookable_here) ??
          estimate.options.find((o) => o.bookable_here) ??
          estimate.options[0]
        choose(first?.ride_option_id)
      },
      'Check your addresses, pickup time and service area. If this continues, sign in again or contact the fleet.',
    )
  }
  /** Prices the same route again with different savings. */
  function reprice(next: Picks) {
    if (!choices) return
    setPicks(next)
    void run(
      'prices_loaded',
      async () => setChoices({ route: choices.route, estimate: await api.prices(choices.route, next) }),
      'Couldn’t update your savings. Try again.',
    )
  }
  function prepare() {
    if (!choices || !chosen) return
    void run(
      'review_opened',
      async () => {
        setReview(
          await api.prepare(
            {
              ...choices.route,
              ride_option_id: chosen,
              notes: notes.trim() || undefined,
              promo_code: promo.trim() || undefined,
              savings: option?.savings ? picks : undefined,
            },
            quote,
          ).catch((error: unknown) => {
            // Meter's checkout page can't take wallet savings yet.
            if (error instanceof Refusal && /savings/i.test(error.message))
              throw new Refusal(
                'Savings can’t be used for this ride yet. Turn off credit, offers and vouchers to book it.',
              )
            throw error
          }),
        )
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
            finish(
              checkout
                ? {
                    title: 'Finish checkout',
                    message: 'Your ride is booked once you confirm and pay on Meter’s secure page.',
                    link: ride.action_link,
                  }
                : ride.next_step === 'finish_payment'
                  ? {
                      title: 'Payment needed',
                      message: 'Pay for this ride to keep it.',
                      link: ride.action_link,
                      bookingId: ride.booking_id,
                    }
                  : {
                      title: config ? 'Ride requested' : 'Preview ride added',
                      message: config
                        ? fleet.name + ' has your request. Follow it in Activity.'
                        : 'Open Activity to see the sample ride.',
                      link: ride.action_link,
                    },
            )
            if (checkout && ride.action_link) {
              track('checkout_opened')
              await open(ride.action_link.url)
            }
          } else if ('quote_request' in result && result.quote_request) {
            finish({
              title: config ? 'Quote requested' : 'Preview quote complete',
              message: fleet.name + ' will reply with a price.',
              link: result.quote_request.action_link,
            })
          } else throw Error('Check activity')
        } catch (error) {
          finish({
            title: 'Check before trying again',
            message: 'We couldn’t confirm the result. Open ' + (quote ? 'My quotes' : 'Activity') + ' first.',
          })
          throw error
        }
      },
      'We couldn’t verify the result. Check your account before making another request.',
    )
  }

  function pay() {
    const pending = outcome
    if (!pending?.bookingId) return
    void run(
      'payment_finished',
      async () => {
        const result = await payBooking(pending.bookingId!)
        if (result === 'canceled') return false
        if (result === 'web') {
          if (!pending.link) throw Error('No payment page')
          await open(pending.link.url)
          return
        }
        finish({
          title: 'Ride requested',
          message: fleet.name + ' has your request. Follow it in Activity.',
        })
      },
      'Payment didn’t go through. Try again, or open the ride in Activity.',
    )
  }

  const title = outcome
    ? 'Request status'
    : review
      ? 'Review'
      : choices
        ? 'Choose a ride'
        : quote
          ? 'Get a quote'
          : 'Plan your ride'
  const option = choices?.estimate.options.find((o) => o.ride_option_id === chosen)

  if (outcome)
    return (
      <>
        <Stack.Screen options={{ title, headerBackVisible: false, gestureEnabled: false }} />
        <Screen
          header
          footer={
            <>
              {config && outcome.bookingId ? (
                <Button busy={busy} busyLabel="Opening payment…" label="Pay for ride" onPress={pay} />
              ) : (
                outcome.link && (
                  <Button label={outcome.link.label} onPress={() => void open(outcome.link!.url)} />
                )
              )}
              <Button
                variant={outcome.link || outcome.bookingId ? 'tertiary' : 'primary'}
                label={quote ? 'Go to account' : 'View activity'}
                onPress={() => router.dismissTo(quote ? '/account' : '/activity')}
              />
            </>
          }
        >
          <View style={{ alignItems: 'center', gap: 12, paddingTop: 48 }}>
            <View style={{ width: 72, height: 72, borderRadius: 36, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name={{ ios: outcome.link ? 'creditcard' : 'checkmark', android: outcome.link ? 'credit_card' : 'check' }} size={32} color={accent} />
            </View>
            <Text accessibilityRole="header" style={[type.title, { color: colors.label, textAlign: 'center' }]}>
              {outcome.title}
            </Text>
            <Text style={[type.body, { color: colors.secondary, textAlign: 'center' }]}>{outcome.message}</Text>
          </View>
        </Screen>
      </>
    )

  if (review) {
    const trip =
      'ride_request' in review.preview
        ? review.preview.ride_request
        : 'quote_request' in review.preview
          ? review.preview.quote_request
          : null
    const change = (field: string) => review.preview.changes.find((c) => c.field === field)?.to
    const time = change('pickup_time')
    const shown = new Set<string>()
    const rows: [string, string][] = [
      ['Pickup', trip ? address(trip.pickup) : String(change('pickup') ?? '')],
      ['Destination', trip?.dropoff ? address(trip.dropoff) : String(change('dropoff') ?? '')],
      ['Pickup time', !time || time === 'asap' ? 'Now' : new Date(String(time)).toLocaleString()],
      ['Ride', String(change('ride_option') ?? option?.name ?? '')],
      ['Passengers', String(change('passengers') ?? count)],
      ['Price', trip?.price.display ?? String(change('price') ?? '')],
      ['Payment', String(change('payment') ?? '')],
      ['Cancellation', String(change('cancellation_policy') ?? '')],
    ]
    const visible = rows.filter(([, v]) => v && v !== 'undefined' && !shown.has(v) && shown.add(v))
    const notesShown = (review.preview.proposal?.notes ?? []).filter((n) => !shown.has(n.text) && shown.add(n.text))
    const checkout = review.preview.proposal?.notes?.some((n) => n.code === 'meter_checkout')
    return (
      <>
        <Stack.Screen options={{ title, gestureEnabled: !busy, headerBackVisible: !busy }} />
        <Screen
          header
          footer={
            <>
              <Button
                testID="confirm"
                busy={busy}
                busyLabel="Sending…"
                label={
                  quote
                    ? 'Request quote'
                    : !config
                      ? 'Confirm preview ride'
                      : checkout
                        ? 'Continue to checkout'
                        : 'Request ride'
                }
                onPress={confirm}
              />
              <Button variant="tertiary" label="Change ride" disabled={busy} onPress={() => setReview(undefined)} />
            </>
          }
        >
          {!config && <Message>Preview · No payment or dispatch</Message>}
          <Card>
            {visible.map(([label, value]) => (
              <Detail key={label} label={label} value={value} />
            ))}
            {!!review.args.notes && <Detail label="Driver note" value={String(review.args.notes)} />}
            {!!review.args.promo_code && <Detail label="Promo code" value={String(review.args.promo_code)} />}
          </Card>
          {trip && 'savings' in trip && trip.savings && trip.savings.total_savings_minor > 0 && (
            <SavingsCard savings={trip.savings} />
          )}
          {notesShown.map((n, i) => (
            <Message key={i}>{n.text}</Message>
          ))}
        </Screen>
      </>
    )
  }

  if (choices) {
    const bookable = !!option?.bookable_here
    return (
      <>
        <Stack.Screen options={{ title, gestureEnabled: !busy, headerBackVisible: !busy }} />
        <Screen
          header
          footer={
            <Button
              testID="choose"
              busy={busy}
              busyLabel="Checking…"
              disabled={!option}
              label={!option ? 'Choose a ride' : bookable ? 'Choose ' + option.name : 'Book ' + option.name + ' on Meter'}
              onPress={() => (bookable ? prepare() : site(fleet, 'booking'))}
            />
          }
        >
          <RouteSummary
            from={address(choices.estimate.pickup)}
            to={choices.estimate.dropoff ? address(choices.estimate.dropoff) : ''}
            onEdit={busy ? undefined : () => setChoices(undefined)}
          />
          <Section title={quote ? 'Ride for the quote' : 'Choose a ride'}>
            <View style={{ gap: 6 }}>
              {choices.estimate.options.map((o) => {
                const selected = o.ride_option_id === chosen
                return (
                  <Pressable
                    key={o.ride_option_id}
                    accessibilityRole="radio"
                    accessibilityState={{ selected }}
                    onPress={() => choose(o.ride_option_id)}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 12,
                      padding: 12,
                      borderRadius: 18,
                      backgroundColor: colors.surface,
                      borderWidth: 2,
                      borderColor: selected ? accent : 'transparent',
                    }}
                  >
                    <View style={{ width: 52, height: 40, borderRadius: 10, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}>
                      <Icon name={{ ios: (o.capacity ?? 4) > 4 ? 'bus.fill' : 'car.fill', android: (o.capacity ?? 4) > 4 ? 'airport_shuttle' : 'local_taxi' }} size={22} />
                    </View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={[type.headline, { color: colors.label }]}>
                        {o.name}
                        {o.capacity ? <Text style={[type.footnote, { color: colors.secondary }]}>{'  ·  ' + o.capacity + ' seats'}</Text> : null}
                      </Text>
                      <Text style={[type.footnote, { color: colors.secondary }]}>
                        {[o.price.mode === 'fixed' ? 'Fixed price' : o.price.mode === 'metered' ? 'Metered' : 'Estimate', o.price.disclosure, !o.bookable_here && 'Book on Meter']
                          .filter(Boolean)
                          .join(' · ')}
                      </Text>
                    </View>
                    {o.savings && o.savings.total_savings_minor > 0 ? (
                      <View style={{ alignItems: 'flex-end' }}>
                        <Text style={[type.headline, { color: colors.label, fontWeight: '700' }]}>
                          {money(o.savings.amount_charged_minor, o.savings.currency)}
                        </Text>
                        <Text
                          accessibilityLabel={'was ' + o.price.display}
                          style={[type.footnote, { color: colors.secondary, textDecorationLine: 'line-through' }]}
                        >
                          {o.price.display}
                        </Text>
                      </View>
                    ) : (
                      <Text style={[type.headline, { color: colors.label, fontWeight: '700' }]}>{o.price.display}</Text>
                    )}
                  </Pressable>
                )
              })}
              {!choices.estimate.options.length && (
                <Message>No rides available. Try a different time or fewer passengers.</Message>
              )}
            </View>
          </Section>
          {option?.savings && (
            <SavingsChoices savings={option.savings} picks={picks} credit={creditOn} onChange={busy ? undefined : reprice} />
          )}
          <Section title={quote ? 'Message to the fleet' : 'Trip details'}>
            <Card>
              <Field label={quote ? 'Special request' : 'Note for driver'} placeholder={quote ? 'Special request' : 'Note for driver'} value={notes} onChangeText={setNotes} maxLength={500} />
              {!quote && config && !option?.savings ? (
                <Field label="Promo code" placeholder="Promo code" value={promo} onChangeText={setPromo} maxLength={64} autoCapitalize="characters" autoCorrect={false} />
              ) : null}
            </Card>
          </Section>
        </Screen>
      </>
    )
  }

  const slots: { slot: Slot; placeholder: string; dot: 'circle' | 'square' | 'small' }[] = [
    { slot: 'pickup', placeholder: 'Pickup address', dot: 'circle' },
    ...(showStop ? [{ slot: 'stop' as const, placeholder: 'Add a stop', dot: 'small' as const }] : []),
    { slot: 'dropoff', placeholder: 'Where to?', dot: 'square' },
  ]
  return (
    <>
      <Stack.Screen options={{ title, gestureEnabled: !busy, headerBackVisible: !busy }} />
      <Screen
        header
        footer={<Button testID="prices" busy={busy} busyLabel="Checking prices…" label="See prices" onPress={prices} />}
      >
        {!config && <Message>Preview · No payment or dispatch</Message>}
        <View ref={scroll} style={{ flexDirection: 'row', gap: 12, paddingVertical: 4, paddingLeft: 14, paddingRight: 8, borderRadius: 18, backgroundColor: colors.surface }}>
          <View style={{ width: 12, alignItems: 'center', paddingVertical: 22 }}>
            {slots.map((s, i) => (
              <View key={s.slot} style={{ flex: i ? 1 : 0, alignItems: 'center' }}>
                {i > 0 && <View style={{ width: 2, flex: 1, minHeight: 20, backgroundColor: colors.separator, marginVertical: 4 }} />}
                <View style={{ width: s.dot === 'small' ? 8 : 11, height: s.dot === 'small' ? 8 : 11, borderRadius: s.dot === 'square' ? 2 : 6, borderWidth: 2, borderColor: colors.label }} />
              </View>
            ))}
          </View>
          <View style={{ flex: 1 }}>
            {slots.map((s, i) => (
              <View key={s.slot} style={{ borderTopWidth: i ? 0.5 : 0, borderTopColor: colors.separator }}>
                <Field
                  label={s.slot === 'pickup' ? 'Pickup' : s.slot === 'stop' ? 'Stop' : 'Destination'}
                  placeholder={s.placeholder}
                  value={(() => { const v = spots[s.slot]; return typeof v === 'string' ? v : v.name })()}
                  onChangeText={(text) => set(s.slot, text)}
                  onFocus={() => setFocus(s.slot)}
                  autoFocus={s.slot === 'dropoff' && !locationLabel(spots.dropoff) && !!locationLabel(spots.pickup)}
                  returnKeyType="done"
                  maxLength={300}
                  autoCorrect={false}
                  style={{ paddingHorizontal: 4 }}
                />
              </View>
            ))}
          </View>
          {!showStop && (
            <Pressable accessibilityRole="button" accessibilityLabel="Add a stop" hitSlop={8} onPress={() => setShowStop(true)} style={{ alignSelf: 'center', width: 36, height: 36, borderRadius: 18, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name={{ ios: 'plus', android: 'add' }} size={16} />
            </Pressable>
          )}
        </View>

        {focus && suggestions.length > 0 && (
          <Card>
            {suggestions.map((p) => (
              <Row
                key={p.place_id ?? p.address}
                icon={{ ios: 'mappin.and.ellipse', android: 'location_on' }}
                title={p.name}
                subtitle={p.address === p.name ? null : p.address.replace(p.name + ', ', '')}
                chevron={false}
                onPress={() => {
                  set(focus, p)
                  setFocus(undefined)
                  Keyboard.dismiss()
                }}
              />
            ))}
          </Card>
        )}

        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {config && focus !== 'dropoff' && (
            <Chip tone="link" icon={{ ios: 'location.fill', android: 'my_location' }} label="Current location" onPress={busy ? undefined : locate} />
          )}
          <Chip
            icon={{ ios: later ? 'calendar' : 'clock', android: later ? 'calendar_month' : 'schedule' }}
            label={later ? 'Later' : 'Now'}
            accessibilityLabel={later ? 'Pickup later. Switch to now' : 'Pickup now. Switch to later'}
            onPress={() => schedule(!later)}
          />
          <Stepper count={count} onChange={setCount} />
          {fleet.rides.some((r) => r.service_type === 'METERED') && (
            <Chip
              tone={metered ? 'accent' : 'neutral'}
              icon={{ ios: 'gauge.with.needle', android: 'speed' }}
              label="Metered"
              onPress={() => setMetered(!metered)}
            />
          )}
        </View>

        {later && (
          <Card>
            {Platform.OS === 'ios' ? (
              <View style={{ paddingHorizontal: 16, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <Text style={[type.body, { color: colors.label }]}>Pickup time</Text>
                <DateTimePicker mode="datetime" display="compact" value={when} minimumDate={new Date()} accentColor={accent} themeVariant="dark" onValueChange={(_, date) => setTime(date)} />
              </View>
            ) : (
              <>
                <Row title={when.toLocaleDateString()} subtitle="Pickup date" onPress={() => show('date')} />
                <Row title={when.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })} subtitle="Pickup time" onPress={() => show('time')} />
              </>
            )}
          </Card>
        )}

        {!focus && places.length > 0 && !locationLabel(spots.dropoff) && (
          <Section title="Saved places">
            <Card>
              {places.map((p) => (
                <Row key={p} icon={{ ios: 'star.fill', android: 'star' }} title={p.split(',')[0]!} subtitle={p.split(',').slice(1).join(',').trim() || null} chevron={false} onPress={() => set('dropoff', p)} />
              ))}
            </Card>
          </Section>
        )}
        {picker && (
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
        )}
      </Screen>
    </>
  )
}

function RouteSummary({ from, to, onEdit }: { from: string; to: string; onEdit?: () => void }) {
  const { accent } = useTheme()
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: radius.card, backgroundColor: colors.surface }}>
      <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
        <Text numberOfLines={1} style={[type.footnote, { color: colors.secondary }]}>{from}</Text>
        <Text numberOfLines={2} style={[type.headline, { color: colors.label }]}>{to || 'No destination'}</Text>
      </View>
      {onEdit && (
        <Pressable accessibilityRole="button" hitSlop={10} onPress={onEdit}>
          <Text style={[type.subhead, { color: accent, fontWeight: '600' }]}>Edit</Text>
        </Pressable>
      )}
    </View>
  )
}

function Stepper({ count, onChange }: { count: number; onChange: (n: number) => void }) {
  const step = (d: number) => onChange(Math.min(20, Math.max(1, count + d)))
  return (
    <View
      accessibilityRole="adjustable"
      accessibilityLabel="Passengers"
      accessibilityValue={{ text: count + (count === 1 ? ' passenger' : ' passengers') }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => step(e.nativeEvent.actionName === 'increment' ? 1 : -1)}
      style={{ flexDirection: 'row', alignItems: 'center', height: 36, borderRadius: 18, backgroundColor: colors.raised }}
    >
      <Pressable accessibilityElementsHidden importantForAccessibility="no" hitSlop={6} onPress={() => step(-1)} style={{ width: 36, height: 36, alignItems: 'center', justifyContent: 'center', opacity: count === 1 ? 0.35 : 1 }}>
        <Icon name={{ ios: 'minus', android: 'remove' }} size={14} />
      </Pressable>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
        <Icon name={{ ios: 'person.fill', android: 'person' }} size={14} />
        <Text style={{ color: colors.label, fontSize: 15, fontWeight: '600' }}>{count}</Text>
      </View>
      <Pressable accessibilityElementsHidden importantForAccessibility="no" hitSlop={6} onPress={() => step(1)} style={{ width: 36, height: 36, alignItems: 'center', justifyContent: 'center', opacity: count === 20 ? 0.35 : 1 }}>
        <Icon name={{ ios: 'plus', android: 'add' }} size={14} />
      </Pressable>
    </View>
  )
}

/** What comes off the fare, in the order Meter applies it, and what's left to pay. */
function SavingsCard({ savings }: { savings: Savings }) {
  return (
    <Card>
      {savings.lines.map((line) => (
        <Row key={line.kind + (line.id ?? '')} title={line.label} trailing={'−' + money(line.amount_minor, savings.currency)} />
      ))}
      <Row title="You pay" trailing={money(savings.amount_charged_minor, savings.currency)} />
    </Card>
  )
}

/** Savings on the chosen ride: a switch for each kind, then what's left to pay. */
function SavingsChoices({
  savings,
  picks,
  credit,
  onChange,
}: {
  savings: Savings
  picks: Picks
  /** The rider's saved choice for credit, used until they flip the switch here. */
  credit: boolean
  onChange?: (next: Picks) => void
}) {
  const set = (next: Picks) => onChange?.({ ...picks, ...next })
  const off = (kind: string) => {
    const line = savings.lines.find((l) => l.kind === kind)
    if (!line) return null
    const amount = '−' + money(line.amount_minor, savings.currency)
    return kind === 'credit'
      ? amount + ' of ' + money(savings.credit_available_minor, savings.currency)
      : line.label + ' · ' + amount
  }
  const paid = savings.amount_charged_minor === 0
  const vouchers = savings.vouchers_available > 0 || picks.voucher_id === null
  const offers = savings.offers_available > 0 || picks.offer_id === null
  const hasCredit = savings.credit_available_minor > 0
  if (!vouchers && !offers && !hasCredit) return null
  return (
    <Section title="Savings" footer="Vouchers pay first, then one offer, then your fleet credit.">
      <Card>
        {vouchers && (
          <Toggle
            title="Use a voucher"
            subtitle={off('voucher') ?? (picks.voucher_id === null ? 'Paying yourself' : 'None for this ride')}
            value={picks.voucher_id !== null}
            disabled={!onChange}
            onChange={(on) => set({ voucher_id: on ? undefined : null })}
          />
        )}
        {offers && (
          <Toggle
            title="Use an offer"
            subtitle={off('offer') ?? (picks.offer_id === null ? 'Not using an offer' : paid ? 'Not needed for this ride' : 'None for this ride')}
            value={picks.offer_id !== null}
            disabled={!onChange}
            onChange={(on) => set({ offer_id: on ? undefined : null })}
          />
        )}
        {hasCredit && (
          <Toggle
            title="Use fleet credit"
            subtitle={off('credit') ?? money(savings.credit_available_minor, savings.currency) + ' available'}
            value={picks.use_credit ?? credit}
            disabled={!onChange}
            onChange={(on) => set({ use_credit: on })}
          />
        )}
        <Row title="You pay" trailing={money(savings.amount_charged_minor, savings.currency)} />
      </Card>
    </Section>
  )
}
