import { BookingPause } from '../src/ServiceNotice'
import DateTimePicker from '@expo/ui/community/datetime-picker'
import { router, useLocalSearchParams, Stack } from 'expo-router'
import { useEffect, useRef, useState } from 'react'
import { Alert, Keyboard, Platform, Pressable, Text, useColorScheme, View } from 'react-native'
import { config } from '../src/auth'
import { address, money, type Area, type Estimate, type Savings } from '../src/contracts'
import { distance, locationLabel, narrowPlaces, PaymentMethodRequired, Refusal, type Location as Spot, type Picks, type Point, type Review, type Route, type Search } from '../src/rides'
import { openWallet, payBooking } from '../src/payments'
import { open, site, useOperation, useSession } from '../src/session'
import { track } from '../src/telemetry'
import { colors } from '../src/colors'
import { accent as accentHex, radius, type } from '../src/theme'
import {
  Button,
  Card,
  Chip,
  Detail,
  Field,
  type FieldHandle,
  Icon,
  MapContext,
  Message,
  RouteMap,
  Row,
  Screen,
  Section,
  Toggle,
  useTheme,
} from '../src/ui'
import { tripLabel } from '../src/route'
import { useBookingReview } from '../src/useBookingReview'
import { useHere } from '../src/where'

type Slot = 'pickup' | 'stop' | 'dropoff'

const sameText = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

/** Suggestions for the field being typed in, after the rider pauses, centred on `near` when known. */
function useSuggestions(query: string, field: Slot | undefined, near: Point | null) {
  const { api } = useSession()
  const [search, setSearch] = useState<Search & { query: string; field: Slot; near: Point | null }>()
  useEffect(() => {
    if (!field || query.length < 3) return setSearch(undefined)
    void api.prepareSearch()
    const controller = new AbortController()
    const started = performance.now()
    const timer = setTimeout(async () => {
      const found = await api.places(query, near, controller.signal)
      if (controller.signal.aborted) return
      if (__DEV__ && config && !found.unavailable)
        console.debug('Place search including debounce (ms)', Math.round(performance.now() - started))
      setSearch((previous) => ({
        ...found,
        field,
        query,
        near,
        places: found.unavailable && previous?.field === field && previous.near === near
          ? narrowPlaces(previous.query, previous.places, query)
          : found.places,
      }))
    }, 300)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [api, query, field, near])
  if (!search || field !== search.field || near !== search.near || query.length < 3)
    return { places: [], area: null, unavailable: false }
  if (query === search.query) return search
  return { places: narrowPlaces(search.query, search.places, query), area: null, unavailable: false }
}

export default function Plan() {
  const { fleet, note, api, places, current } = useSession()
  const { accent } = useTheme()
  // The date picker takes a plain color, so it reads the appearance itself.
  const scheme = useColorScheme()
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
  // Until the rider edits a field it just focused, the picker shows where to start, not a search for its old text.
  const [edited, setEdited] = useState(false)
  const typed = focus && edited ? spots[focus] : ''
  const { here, request } = useHere()
  const atHere = here.status === 'on' && spots.pickup === here.place
  const query = typeof typed === 'string' ? typed.trim() : ''
  const near = here.status === 'on' ? here.place : null
  const search = useSuggestions(query, focus, near)
  // The area Meter last searched around, kept for the map card between searches.
  const [area, setArea] = useState<Area | null>(null)
  useEffect(() => {
    if (search.area) setArea(search.area)
  }, [search.area])
  const [notes, setNotes] = useState(quote ? '' : note)
  const [promo, setPromo] = useState('')
  const [later, schedule] = useState(mode === 'later')
  const [when, setTime] = useState(() => new Date(Date.now() + 3600000))
  const [picker, show] = useState<'date' | 'time'>()
  const [count, setCount] = useState(1)
  const [metered, setMetered] = useState(false)
  const [choices, setChoices] = useState<{ estimate: Estimate; route: Route }>()
  // Meter's trip time and distance for the route last priced, shown on the map until the route changes.
  const [trip, setTrip] = useState<{ key: string; label: string | null }>()
  const [chosen, choose] = useState<string>()
  // Wallet savings to use: omitted keys take the best; null turns one off.
  const [picks, setPicks] = useState<Picks>({})
  // Whether the rider's credit pays for rides unless they switch it off here.
  const [creditOn, setCreditOn] = useState(true)
  const [paymentStep, setPaymentStep] = useState<'needed' | 'saved'>()
  const [review, setReview] = useState<Review>()
  const [outcome, finish] = useState<{
    title: string
    message: string
    link?: { label: string; url: string } | null
    /** A booked ride whose payment the rider finishes in the app. */
    bookingId?: string | null
    checkout?: boolean
    booked?: boolean
  }>()
  const { busy, run } = useOperation()
  useBookingReview(!!outcome?.booked && !busy && fleet.availability !== 'paused')
  const set = (slot: Slot, value: Spot) => setSpots((s) => ({ ...s, [slot]: value }))
  const legs = [spots.pickup, ...(showStop && locationLabel(spots.stop).trim() ? [spots.stop] : []), spots.dropoff]
  const routeKey = legs.map((s) => locationLabel(s).trim()).join('|')
  // The map needs a point for every stop, so it shows once each is a picked place or Current location.
  const mapPoints = legs.every((s) => typeof s !== 'string') ? (legs as Point[]) : null
  const scroll = useRef(null)
  // iOS puts the caret where a filled field is tapped, ignoring selectTextOnFocus; select the text after the tap lands.
  const fields = useRef<Partial<Record<Slot, FieldHandle | null>>>({})

  // Once the rider's position is known, it is the pickup unless they typed one.
  useEffect(() => {
    if (here.status === 'on' && !locationLabel(spots.pickup)) set('pickup', here.place)
  }, [here])
  // The field being typed in, updated at once (state lags a render). When the
  // picker closes, iOS can send the typed text again as it drops the keyboard;
  // a field that isn't focused ignores it, so a picked place isn't overwritten.
  const typing = useRef<Slot | undefined>(undefined)
  function close() {
    typing.current = undefined
    setFocus(undefined)
    Keyboard.dismiss()
  }
  function pickupHere() {
    if (here.status === 'on') {
      set('pickup', here.place)
      return close()
    }
    void run('location_requested', request, 'Couldn’t find your location. Enter your pickup instead.')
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
        setTrip({ key: routeKey, label: tripLabel(estimate) })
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
    setPaymentStep(undefined)
    setPicks(next)
    void run(
      'prices_loaded',
      async () => setChoices({ route: choices.route, estimate: await api.prices(choices.route, next) }),
      'Couldn’t update your savings. Try again.',
    )
  }
  function addPayment() {
    void run(
      'wallet_opened',
      async () => {
        if ((await openWallet()) === 'canceled') return false
        setPaymentStep('saved')
      },
      'Couldn’t open your payment methods. Try again.',
    )
  }
  function prepare() {
    if (!choices || !chosen) return
    void run(
      'review_opened',
      async () => {
        const preview = await api
          .prepare(
            {
              ...choices.route,
              ride_option_id: chosen,
              notes: notes.trim() || undefined,
              promo_code: promo.trim() || undefined,
              savings: option?.savings ? picks : undefined,
            },
            quote,
          )
          .catch((error: unknown) => {
            if (error instanceof PaymentMethodRequired) {
              if (paymentStep === 'saved') {
                throw new Refusal('Meter hasn’t confirmed the new default yet. Wait a moment and review again, or check Wallet.')
              }
              setPaymentStep('needed')
              return null
            }
            // Meter's checkout page can't take wallet savings yet.
            if (error instanceof Refusal && /savings/i.test(error.message))
              throw new Refusal(
                'Savings can’t be used for this ride yet. Turn off credit, offers and vouchers to book it.',
              )
            throw error
          })
        if (!preview) return false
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
            finish(
              checkout
                ? {
                    title: 'Finish checkout',
                    message: 'Your ride is booked once you confirm and pay on Meter’s secure page.',
                    link: ride.action_link && { ...ride.action_link, label: 'Finish checkout on Meter' },
                    checkout: true,
                  }
                : ride.next_step === 'finish_payment'
                  ? {
                      title: 'Payment needed',
                      message: 'Pay for this ride to keep it.',
                      link: ride.action_link,
                      bookingId: ride.booking_id,
                    }
                  : {
                      booked: ride.next_step === 'track' && !!ride.booking_id,
                      title: config ? 'Ride requested' : 'Preview ride added',
                      message: config
                        ? fleet.name + ' has your request. Follow it in Activity.'
                        : 'Open Activity to see the sample ride.',
                      link: ride.action_link,
                    },
            )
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
        finish({
          booked: true,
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
                  <Button label={outcome.link.label} onPress={() => {
                    if (outcome.booked) finish({ ...outcome, booked: false })
                    if (outcome.checkout) track('checkout_opened')
                    void open(outcome.link!.url)
                  }} />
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

  if (fleet.availability === 'paused') return <BookingPause header />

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
                        ? 'Prepare checkout on Meter'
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
    const needsCard = paymentStep === 'needed'
    const label = needsCard
      ? 'Add payment method'
      : paymentStep === 'saved'
        ? 'Review ride'
        : !option
          ? 'Choose a ride'
          : bookable
            ? 'Choose ' + option.name
            : 'Book ' + option.name + ' on Meter'
    return (
      <>
        <Stack.Screen options={{ title, gestureEnabled: !busy, headerBackVisible: !busy }} />
        <Screen
          header
          footer={
            <>
              {needsCard && (
                <Message>
                  Save a default payment method for your Meter account. Meter can use it across fleets for rides you confirm, including later holds and charges.
                </Message>
              )}
              {paymentStep === 'saved' && <Message>Payment method saved. Review before booking.</Message>}
              <Button
                testID="choose"
                busy={busy}
                busyLabel={needsCard ? 'Opening payment…' : 'Checking…'}
                disabled={!option}
                label={label}
                onPress={() => (needsCard ? addPayment() : bookable ? prepare() : site(fleet, 'booking'))}
              />
            </>
          }
        >
          <RouteSummary
            from={address(choices.estimate.pickup)}
            to={choices.estimate.dropoff ? address(choices.estimate.dropoff) : ''}
            trip={tripLabel(choices.estimate)}
            onEdit={busy ? undefined : () => {
              setPaymentStep(undefined)
              setChoices(undefined)
            }}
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
                    disabled={busy}
                    onPress={() => {
                      setPaymentStep(undefined)
                      choose(o.ride_option_id)
                    }}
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
    { slot: 'pickup', placeholder: 'Street address or place', dot: 'circle' },
    ...(showStop ? [{ slot: 'stop' as const, placeholder: 'Add a stop', dot: 'small' as const }] : []),
    { slot: 'dropoff', placeholder: 'Where to?', dot: 'square' },
  ]
  const shown = (slot: Slot) => {
    if (slot === 'pickup' && atHere) return 'Current location'
    const v = spots[slot]
    return typeof v === 'string' ? v : v.name
  }
  const pick = (place: Spot) => {
    if (focus) set(focus, place)
    close()
  }
  const results = search.places
    .map((p) => ({ place: p, away: near ? distance(near, p) : null }))
    .sort((a, b) => (a.away && b.away ? a.away.km - b.away.km : 0))
  const savedMatches = places.filter((p) =>
    p.toLowerCase().includes(query.toLowerCase()) &&
    !results.some(({ place }) => sameText(place.address, p)),
  )
  const lookingAt =
    here.status === 'on'
      ? `Nearest to you first · ${here.area}`
      : area
        ? `Around ${area.label}${area.approximate ? ' · approximate' : ''}`
        : null
  const precise = (
    <Chip
      tone="link"
      icon={{ ios: 'location.fill', android: 'my_location' }}
      label={here.status === 'off' && here.blocked ? 'Turn on in Settings' : 'Use precise location'}
      onPress={busy ? undefined : pickupHere}
    />
  )

  return (
    <>
      <Stack.Screen
        options={{
          title,
          gestureEnabled: !busy,
          headerBackVisible: !busy,
          headerRight: focus
            ? () => (
                <Pressable accessibilityRole="button" hitSlop={10} onPress={close}>
                  <Text style={[type.headline, { color: accent }]}>Done</Text>
                </Pressable>
              )
            : undefined,
        }}
      />
      <Screen
        header
        footer={
          focus ? undefined : (
            <Button testID="prices" busy={busy} busyLabel="Checking prices…" label="See prices" onPress={prices} />
          )
        }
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
              <View
                key={s.slot}
                style={{
                  borderTopWidth: i ? 0.5 : 0,
                  borderTopColor: colors.separator,
                  borderRadius: 12,
                  backgroundColor: focus === s.slot ? colors.raised : undefined,
                }}
              >
                <Field
                  label={s.slot === 'pickup' ? 'Pickup' : s.slot === 'stop' ? 'Stop' : 'Destination'}
                  placeholder={s.placeholder}
                  value={shown(s.slot)}
                  onChangeText={(text) => {
                    if (typing.current !== s.slot) return
                    setEdited(true)
                    set(s.slot, text)
                  }}
                  ref={(input) => {
                    fields.current[s.slot] = input
                  }}
                  onFocus={() => {
                    typing.current = s.slot
                    setEdited(false)
                    setFocus(s.slot)
                    const length = shown(s.slot).length
                    if (length) setTimeout(() => fields.current[s.slot]?.setSelection(0, length), 80)
                  }}
                  clearButtonMode="while-editing"
                  onSubmitEditing={close}
                  selectTextOnFocus
                  autoFocus={s.slot === 'dropoff' && !locationLabel(spots.dropoff) && !!locationLabel(spots.pickup)}
                  returnKeyType="done"
                  maxLength={300}
                  autoCorrect={false}
                  style={{ paddingHorizontal: 8, ...(s.slot === 'pickup' && atHere ? { color: colors.link } : {}) }}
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

        {focus && query.length >= 3 && (
          <View style={{ gap: 8 }}>
            {lookingAt && (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginHorizontal: 4 }}>
                <Icon name={{ ios: near ? 'location.fill' : 'circle.dashed', android: near ? 'my_location' : 'radio_button_unchecked' }} size={12} color={near ? colors.link : colors.secondary} />
                <Text style={[type.footnote, { color: colors.secondary }]}>{lookingAt}</Text>
              </View>
            )}
            {savedMatches.length > 0 && (
              <Card>
                {savedMatches.map((place) => (
                  <Row
                    key={place}
                    icon={{ ios: 'star.fill', android: 'star' }}
                    title={place}
                    match={query}
                    subtitle="Saved on this phone"
                    chevron={false}
                    onPress={() => pick(place)}
                  />
                ))}
              </Card>
            )}
            {search.unavailable && (
              <Text style={[type.footnote, { color: colors.secondary }]}>
                Suggestions paused. Enter the full address, including the city.
              </Text>
            )}
            <Card>
              {results.map(({ place: p, away }) => (
                <Row
                  key={p.place_id ?? p.address}
                  icon={{ ios: 'mappin.and.ellipse', android: 'location_on' }}
                  title={p.name}
                  match={query}
                  caption={away?.label}
                  subtitle={p.address === p.name ? null : p.address.replace(p.name + ', ', '')}
                  chevron={false}
                  onPress={() => pick(p)}
                />
              ))}
              {config && results.length > 0 && (
                <Text style={[type.footnote, { color: colors.label, alignSelf: 'flex-end', margin: 12 }]}>
                  Google Maps
                </Text>
              )}
              {!results.some((r) => sameText(r.place.address, query) || sameText(r.place.name, query)) && (
                <Row
                  icon={{ ios: 'text.cursor', android: 'edit_location' }}
                  title={`Use “${query}”`}
                  subtitle="Meter finds the exact spot when you see prices."
                  chevron={false}
                  onPress={() => pick(query)}
                />
              )}
            </Card>
          </View>
        )}

        {focus && query.length < 3 && (
          <>
            {focus === 'pickup' && near && !atHere && (
              <Card>
                <Row
                  icon={{ ios: 'location.fill', android: 'my_location' }}
                  title="Current location"
                  subtitle={near.address}
                  chevron={false}
                  onPress={() => pick(near)}
                />
              </Card>
            )}
            {here.status === 'on' ? (
              <MapContext mark="precise" title={`Near ${here.area}`} subtitle="Places closest to you come first." />
            ) : here.status === 'checking' ? (
              <MapContext mark="none" title="Finding where you are…" subtitle="You can type an address now." />
            ) : area ? (
              <MapContext
                mark={area.approximate ? 'approximate' : 'precise'}
                title={`Around ${area.label}`}
                subtitle={area.approximate ? 'Approximate, from your network. Search starts here.' : 'Search starts here.'}
                action={precise}
              />
            ) : (
              <MapContext
                mark="none"
                title="Location is off"
                subtitle="Turn it on to see the closest places first, or type an address."
                action={precise}
              />
            )}
            {places.length > 0 && (
              <Section title="Saved places">
                <Card>
                  {places.map((p) => (
                    <Row key={p} icon={{ ios: 'star.fill', android: 'star' }} title={p.split(',')[0]!} subtitle={p.split(',').slice(1).join(',').trim() || null} chevron={false} onPress={() => pick(p)} />
                  ))}
                </Card>
              </Section>
            )}
          </>
        )}

        {!focus && mapPoints && (
          <RouteMap
            points={mapPoints}
            caption={trip?.key === routeKey ? trip.label : `${distance(mapPoints[0]!, mapPoints[mapPoints.length - 1]!).label} apart`}
            label={`Map of the route from ${shown('pickup')} to ${shown('dropoff')}`}
          />
        )}

        {!focus && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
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
        )}

        {!focus && later && (
          <Card>
            {Platform.OS === 'ios' ? (
              <View style={{ paddingHorizontal: 16, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <Text style={[type.body, { color: colors.label }]}>Pickup time</Text>
                <DateTimePicker mode="datetime" display="compact" value={when} minimumDate={new Date()} accentColor={accentHex(fleet.color, scheme === 'light' ? 'light' : 'dark')} onValueChange={(_, date) => setTime(date)} />
              </View>
            ) : (
              <>
                <Row title={when.toLocaleDateString()} subtitle="Pickup date" onPress={() => show('date')} />
                <Row title={when.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })} subtitle="Pickup time" onPress={() => show('time')} />
              </>
            )}
          </Card>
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

function RouteSummary({ from, to, trip, onEdit }: { from: string; to: string; trip?: string | null; onEdit?: () => void }) {
  const { accent } = useTheme()
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: radius.card, backgroundColor: colors.surface }}>
      <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
        <Text numberOfLines={1} style={[type.footnote, { color: colors.secondary }]}>{from}</Text>
        <Text numberOfLines={2} style={[type.headline, { color: colors.label }]}>{to || 'No destination'}</Text>
        {trip && <Text style={[type.footnote, { color: colors.secondary }]}>{trip}</Text>}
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
