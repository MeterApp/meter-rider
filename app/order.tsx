import { router, Stack } from 'expo-router'
import { useEffect, useRef, useState } from 'react'
import { BackHandler, LayoutAnimation, Pressable, Text, View } from 'react-native'
import { config } from '../src/auth'
import { useOffer, usePrices, useTrip } from '../src/booking'
import { colors } from '../src/colors'
import { address, money, type Estimate, type Savings } from '../src/contracts'
import { success, tick } from '../src/haptics'
import { RouteMap } from '../src/map'
import { openWallet, payBooking } from '../src/payments'
import {
  distance,
  locationLabel,
  type Location as Spot,
  type Picks,
  type Review,
} from '../src/rides'
import { tripLabel } from '../src/route'
import { open, site, useOperation, useSession } from '../src/session'
import { report, track } from '../src/telemetry'
import { type } from '../src/theme'
import { filled, lapsed, legs, plausible, sameTerms, type Slot, type Terms } from '../src/trip'
import { Button, Card, Chip, Field, Icon, Message, Row, Screen, Toggle, useTheme } from '../src/ui'
import { WhenCard, WhenChip } from '../src/when'
import { usePoints } from '../src/where'

type Option = Estimate['options'][number]
type Outcome = {
  title: string
  message: string
  bookingId?: string | null
  /** What the rider still has to do for the ride to go ahead. */
  todo?: 'pay' | 'checkout'
  url?: string
}

/**
 * The whole order on one screen: the route on a map, the rides and their
 * prices, and at the bottom how it's paid, the terms and the button. Meter
 * checks the chosen ride as it changes, so one tap orders what is shown.
 */
export default function Order() {
  const { fleet, api, select } = useSession()
  const { trip, change } = useTrip()
  const { busy, run } = useOperation()
  const prices = usePrices(trip)
  const options = prices.estimate?.options ?? []
  const [picked, choose] = useState<string>()
  const option =
    options.find((o) => o.ride_option_id === picked) ??
    options.find((o) => o.recommended && o.bookable_here) ??
    options.find((o) => o.bookable_here) ??
    options[0]
  const { offer, renew, recheck } = useOffer(
    trip,
    prices.fresh && option?.bookable_here ? option.ride_option_id : null,
    !!option?.savings,
  )
  const [cardSaved, setCardSaved] = useState(false)
  const [changed, setChanged] = useState(false)
  const [wallet, showWallet] = useState(false)
  const [writing, write] = useState<'note' | 'promo'>()
  const [outcome, finish] = useState<Outcome>()
  // Whether the rider's credit pays for rides unless they switch it off here.
  const [creditOn, setCreditOn] = useState(true)
  useEffect(() => {
    let live = true
    api
      .wallet()
      .then((w) => live && w && setCreditOn(w.use_credit_on_rides))
      .catch(() => undefined)
    return () => {
      live = false
    }
  }, [api])

  const stops = legs(trip.spots)
  const { points: found, exact } = usePoints(stops)
  const points =
    found && (exact || plausible(found, prices.estimate?.distance_meters)) ? found : null
  const apart = points ? distance(points[0]!, points[points.length - 1]!).label + ' apart' : null
  const agreed = offer.status === 'ready' ? offer.terms : null
  // While Meter checks a change, the last payment and terms stay put so the footer doesn't jump.
  // The button waits for the new ones.
  const last = useRef<Terms | null>(null)
  if (agreed) last.current = agreed
  const read = agreed ?? (offer.status === 'checking' ? last.current : null)
  useEffect(() => setChanged(false), [option?.ride_option_id, trip])

  // Android's back button follows the same rule as the header: an order being sent
  // can't be left, and one that was sent leads home, not back to the order button.
  const done = !!outcome
  useEffect(() => {
    if (!busy && !done) return
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!busy) router.dismissAll()
      return true
    })
    return () => back.remove()
  }, [busy, done])

  /** Meter's reading of a typed address, once it has priced the route. */
  const place = (slot: Slot) => {
    const spot: Spot = trip.spots[slot]
    if (typeof spot !== 'string') return spot.name
    const meter =
      slot === 'pickup'
        ? prices.estimate?.pickup
        : slot === 'dropoff'
          ? prices.estimate?.dropoff
          : null
    return (meter && address(meter)) || locationLabel(spot)
  }
  const edit = (slot: Slot) => router.push({ pathname: '/plan', params: { edit: slot } })
  const toggleWallet = () => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut)
    showWallet(!wallet)
  }

  function addPayment() {
    void run(
      'wallet_opened',
      async () => {
        if ((await openWallet()) === 'canceled') return false
        setCardSaved(true)
        recheck()
      },
      'Couldn’t open your payment methods. Try again.',
    )
  }
  function order() {
    if (offer.status !== 'ready') return
    void run(
      trip.quote ? 'quote_requested' : 'ride_requested',
      async () => {
        let { review } = offer
        if (lapsed(review)) {
          const next = await renew()
          // Order only what the rider read. Anything new needs another tap.
          if (next.status !== 'ready' || !sameTerms(next.terms, offer.terms)) {
            setChanged(next.status === 'ready')
            return false
          }
          review = next.review
        }
        setChanged(false)
        return submit(review, offer.terms)
      },
      'Couldn’t check this ride with Meter. Nothing was ordered.',
    )
  }
  async function submit(review: Review, { checkout }: Terms) {
    try {
      const result = await api.confirm(review)
      if ('ride_request' in result && result.ride_request) {
        const ride = result.ride_request
        if (ride.next_step === 'send_checkout_link') {
          const url = ride.action_link!.url
          finish({
            title: 'Finish checkout',
            message: 'Your ride is booked once you confirm and pay on Meter’s secure page.',
            todo: 'checkout',
            url,
          })
          // The button named the checkout page, so go straight there.
          if (checkout) openCheckout(url)
          return
        }
        if (ride.next_step === 'finish_payment') {
          finish({
            title: 'Payment needed',
            message: 'Pay for this ride to keep it.',
            todo: 'pay',
            bookingId: ride.booking_id,
            url: ride.action_link?.url,
          })
          if (config && ride.booking_id)
            await settle(ride.booking_id).catch(() => report('payment_finished'))
          return
        }
        requested(ride.booking_id)
      } else if ('quote_request' in result && result.quote_request) {
        success()
        finish({
          title: config ? 'Quote requested' : 'Preview quote complete',
          message: fleet.name + ' will reply with a price.',
        })
      } else throw Error('Check activity')
    } catch {
      // The request may have gone through, so never offer to send it again from here.
      report(trip.quote ? 'quote_requested' : 'ride_requested')
      finish({
        title: 'Check before trying again',
        message:
          'We couldn’t confirm the result. Open ' +
          (trip.quote ? 'My quotes' : 'Activity') +
          ' first.',
      })
      return false
    }
  }
  function requested(bookingId: string | null) {
    success()
    finish({
      title: config ? (trip.when ? 'Ride reserved' : 'Ride requested') : 'Preview ride added',
      message: config
        ? fleet.name + ' has your request. Open the ride to follow it and see your driver.'
        : 'No driver is called. Open the ride to see how it looks.',
      bookingId,
    })
  }
  function openCheckout(url: string) {
    track('checkout_opened')
    void open(url)
  }
  /** Opens the payment sheet for a booked ride. */
  async function settle(bookingId: string) {
    if ((await payBooking(bookingId)) === 'canceled') return false
    requested(bookingId)
  }
  function view() {
    if (trip.quote) return router.dismissTo('/account')
    void run(
      'activity_loaded',
      async () => {
        const rides = outcome?.bookingId ? await api.activity().catch(() => []) : []
        const ride = rides.find((r) => r.booking_id === outcome?.bookingId)
        router.dismissTo('/activity')
        if (ride) {
          select(ride)
          router.push('/details')
        }
      },
      'Open Activity to see your ride.',
    )
  }

  const map = (
    <RouteMap
      points={points}
      caption={(prices.estimate && tripLabel(prices.estimate)) ?? apart}
      label={`Map of the route from ${place('pickup')} to ${place('dropoff')}`}
    />
  )
  const header = {
    title: '',
    headerTransparent: true,
    headerStyle: { backgroundColor: 'transparent' },
    headerBackVisible: !busy && !outcome,
    gestureEnabled: !busy && !outcome,
  }

  if (outcome) {
    const { todo, bookingId, url } = outcome
    return (
      <>
        <Stack.Screen options={header} />
        <Screen
          header
          hero={map}
          footer={
            <>
              {todo === 'pay' && config && bookingId ? (
                <Button
                  busy={busy}
                  busyLabel="Opening payment…"
                  label="Pay for ride"
                  onPress={() =>
                    void run(
                      'payment_finished',
                      () => settle(bookingId),
                      'Payment didn’t go through. Try again, or open the ride in Activity.',
                    )
                  }
                />
              ) : todo && url ? (
                <Button label="Finish checkout on Meter" onPress={() => openCheckout(url)} />
              ) : (
                <Button
                  testID="view"
                  busy={busy}
                  busyLabel="Opening…"
                  label={trip.quote ? 'Go to account' : bookingId ? 'View ride' : 'View activity'}
                  onPress={view}
                />
              )}
              <Button
                variant="tertiary"
                label={todo ? 'View activity' : 'Done'}
                disabled={busy}
                onPress={() => (todo ? view() : router.dismissAll())}
              />
            </>
          }
        >
          <View
            accessibilityLiveRegion="polite"
            style={{ gap: 6, paddingHorizontal: 4, paddingVertical: 8 }}
          >
            <Text accessibilityRole="header" style={[type.title, { color: colors.label }]}>
              {outcome.title}
            </Text>
            <Text style={[type.body, { color: colors.secondary }]}>{outcome.message}</Text>
          </View>
          <RouteCard place={place} stop={filled(trip.spots.stop)} />
        </Screen>
      </>
    )
  }

  const checking =
    !prices.problem && (!prices.fresh || (!!option?.bookable_here && offer.status === 'checking'))
  const price = agreed?.price ?? (option && toPay(option))
  const verb = trip.when ? 'Reserve ' : 'Order '
  const action = prices.problem
    ? prices.retry
      ? { label: 'Try again', onPress: prices.retry }
      : { label: 'Change trip', onPress: () => edit('dropoff') }
    : !option
      ? prices.fresh
        ? { label: 'Change trip', onPress: () => edit('dropoff') }
        : { label: 'Getting prices…', onPress: () => undefined }
      : !option.bookable_here
        ? { label: `Book ${option.name} on Meter`, onPress: () => site(fleet, 'booking') }
        : offer.status === 'card'
          ? cardSaved
            ? { label: 'Check again', onPress: recheck }
            : { label: 'Add payment method', onPress: addPayment }
          : offer.status === 'failed'
            ? { label: 'Try again', onPress: recheck }
            : trip.quote
              ? { label: 'Request quote', onPress: order }
              : {
                  label:
                    (agreed?.checkout ? 'Check out on Meter' : verb + option.name) + ' · ' + price,
                  onPress: order,
                }

  const policy = read?.cancellation || trip.quote ? null : option?.cancellation_policy.summary
  const fine = [
    ...new Set(
      [option?.price.disclosure, ...(read?.fine ?? []), policy].filter(
        (line): line is string => !!line,
      ),
    ),
  ]
  const alert = changed
    ? 'Meter updated the price or terms. Check them, then order again.'
    : offer.status === 'failed'
      ? offer.message
      : null

  return (
    <>
      <Stack.Screen options={header} />
      <Screen
        header
        hero={map}
        footer={
          <>
            {option?.bookable_here && !trip.quote && (
              <Payment
                title={
                  offer.status === 'card' ? 'Add a payment method' : (read?.payment ?? 'Payment')
                }
                savings={option.savings ?? null}
                picks={trip.picks}
                credit={creditOn}
                open={wallet}
                onToggle={toggleWallet}
                onPicks={(picks) => {
                  tick()
                  change({ picks })
                }}
                onMethod={config && !busy ? addPayment : undefined}
              />
            )}
            {alert && <Message tone="error">{alert}</Message>}
            {offer.status === 'card' && (
              <Message>
                {cardSaved
                  ? 'Meter hasn’t confirmed your new payment method yet. Wait a moment, then check again.'
                  : 'Save a default payment method for your Meter account. Meter can use it across fleets for rides you confirm, including later holds and charges.'}
              </Message>
            )}
            <Button
              testID="order"
              busy={busy || checking}
              busyLabel={
                busy ? (offer.status === 'card' ? 'Opening payment…' : 'Sending…') : action.label
              }
              label={action.label}
              onPress={action.onPress}
            />
            {!config && <FinePrint lines={['Preview · No payment or dispatch.', ...fine]} />}
            {config && fine.length > 0 && <FinePrint lines={fine} />}
          </>
        }
      >
        <RouteCard place={place} stop={filled(trip.spots.stop)} onEdit={busy ? undefined : edit} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {!trip.when && <WhenChip onChange={(when) => change({ when })} />}
          <Stepper count={trip.passengers} onChange={(passengers) => change({ passengers })} />
          <Chip
            icon={{ ios: trip.notes.trim() ? 'text.bubble.fill' : 'text.bubble', android: 'chat' }}
            label={trip.notes.trim() ? 'Edit note' : 'Add note'}
            onPress={() => write(writing === 'note' ? undefined : 'note')}
          />
          {!trip.quote && config && option && !option.savings && (
            <Chip
              icon={{ ios: 'tag', android: 'sell' }}
              label={trip.promo.trim() || 'Promo code'}
              onPress={() => write(writing === 'promo' ? undefined : 'promo')}
            />
          )}
          {fleet.rides.some((r) => r.service_type === 'METERED') && (
            <Chip
              tone={trip.metered ? 'accent' : 'neutral'}
              icon={{ ios: 'gauge.with.needle', android: 'speed' }}
              label="Metered"
              onPress={() => change({ metered: !trip.metered })}
            />
          )}
        </View>
        {trip.when && <WhenCard when={trip.when} onChange={(when) => change({ when })} />}
        {writing && (
          <Card>
            <Field
              key={writing}
              autoFocus
              label={
                writing === 'promo'
                  ? 'Promo code'
                  : trip.quote
                    ? 'Message to the fleet'
                    : 'Note for driver'
              }
              placeholder={
                writing === 'promo'
                  ? 'Promo code'
                  : trip.quote
                    ? 'Message to the fleet'
                    : 'Gate code, luggage, where to meet'
              }
              value={writing === 'promo' ? trip.promo : trip.notes}
              onChangeText={(text) =>
                change(writing === 'promo' ? { promo: text } : { notes: text })
              }
              maxLength={writing === 'promo' ? 64 : 500}
              autoCapitalize={writing === 'promo' ? 'characters' : 'sentences'}
              autoCorrect={writing !== 'promo'}
              returnKeyType="done"
              onSubmitEditing={() => write(undefined)}
            />
          </Card>
        )}
        {prices.problem ? (
          <View style={{ gap: 4, padding: 16, borderRadius: 18, backgroundColor: colors.surface }}>
            <Text style={[type.headline, { color: colors.label }]}>Couldn’t price this trip</Text>
            <Text style={[type.subhead, { color: colors.secondary }]}>{prices.problem}</Text>
          </View>
        ) : !prices.estimate ? (
          <Waiting />
        ) : options.length ? (
          <View accessibilityRole="radiogroup" style={{ gap: 6 }}>
            {options.map((o) => (
              <Ride
                key={o.ride_option_id}
                option={o}
                selected={o === option}
                onPress={() => {
                  if (o !== option) tick()
                  choose(o.ride_option_id)
                }}
                disabled={busy}
              />
            ))}
          </View>
        ) : (
          <Message>No rides available. Try a different time or fewer passengers.</Message>
        )}
      </Screen>
    </>
  )
}

const toPay = (o: Option) =>
  o.savings && o.savings.total_savings_minor > 0
    ? money(o.savings.amount_charged_minor, o.savings.currency)
    : o.price.display

/** The places on the way. Each opens search on that field, and going back changes nothing. */
function RouteCard({
  place,
  stop,
  onEdit,
}: {
  place: (slot: Slot) => string
  stop: boolean
  onEdit?: (slot: Slot) => void
}) {
  const slots: Slot[] = stop ? ['pickup', 'stop', 'dropoff'] : ['pickup', 'dropoff']
  const names = { pickup: 'pickup', stop: 'stop', dropoff: 'destination' }
  return (
    <Card>
      {slots.map((slot) => (
        <Pressable
          key={slot}
          testID={'edit-' + slot}
          accessibilityRole={onEdit ? 'button' : 'text'}
          accessibilityLabel={
            onEdit ? `Change ${names[slot]}, ${place(slot)}` : `${names[slot]}, ${place(slot)}`
          }
          disabled={!onEdit}
          onPress={() => onEdit?.(slot)}
          style={({ pressed }) => ({
            flexDirection: 'row',
            alignItems: 'center',
            gap: 14,
            minHeight: 48,
            paddingHorizontal: 16,
            opacity: pressed ? 0.6 : 1,
          })}
        >
          <View style={{ width: 11, alignItems: 'center' }}>
            <View
              style={{
                width: slot === 'stop' ? 8 : 11,
                height: slot === 'stop' ? 8 : 11,
                borderRadius: slot === 'dropoff' ? 2 : 6,
                borderWidth: 2,
                borderColor: colors.label,
              }}
            />
          </View>
          <Text
            numberOfLines={2}
            style={[
              slot === 'dropoff' ? type.headline : type.body,
              { flex: 1, color: colors.label },
            ]}
          >
            {place(slot)}
          </Text>
          {onEdit && (
            <Icon name={{ ios: 'pencil', android: 'edit' }} size={16} color={colors.secondary} />
          )}
        </Pressable>
      ))}
    </Card>
  )
}

function Ride({
  option: o,
  selected,
  onPress,
  disabled,
}: {
  option: Option
  selected: boolean
  onPress: () => void
  disabled: boolean
}) {
  const { accent } = useTheme()
  const big = (o.capacity ?? 4) > 4
  const price = toPay(o)
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        padding: 10,
        borderRadius: 18,
        backgroundColor: colors.surface,
        borderWidth: 2,
        borderColor: selected ? accent : 'transparent',
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <View
        style={{
          width: 52,
          height: 40,
          borderRadius: 10,
          backgroundColor: colors.raised,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Icon
          name={{
            ios: big ? 'bus.fill' : 'car.fill',
            android: big ? 'airport_shuttle' : 'local_taxi',
          }}
          size={22}
        />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={[type.headline, { color: colors.label }]}>{o.name}</Text>
        <Text style={[type.footnote, { color: colors.secondary }]}>
          {[
            o.capacity && o.capacity + ' seats',
            o.price.mode === 'fixed'
              ? 'Fixed price'
              : o.price.mode === 'metered'
                ? 'Metered'
                : 'Estimate',
            !o.bookable_here && 'Book on Meter',
          ]
            .filter(Boolean)
            .join(' · ')}
        </Text>
      </View>
      <View style={{ alignItems: 'flex-end' }}>
        <Text style={[type.headline, { color: colors.label, fontWeight: '700' }]}>{price}</Text>
        {price !== o.price.display && (
          <Text
            accessibilityLabel={'was ' + o.price.display}
            style={[type.footnote, { color: colors.secondary, textDecorationLine: 'line-through' }]}
          >
            {o.price.display}
          </Text>
        )}
      </View>
    </Pressable>
  )
}

/** Holds the list's place while prices load, so nothing jumps when they arrive. */
function Waiting() {
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel="Getting prices"
      style={{ gap: 6 }}
    >
      {[0, 1, 2].map((i) => (
        <View
          key={i}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
            padding: 12,
            borderRadius: 18,
            backgroundColor: colors.surface,
            opacity: 1 - i * 0.25,
          }}
        >
          <View
            style={{ width: 52, height: 40, borderRadius: 10, backgroundColor: colors.raised }}
          />
          <View style={{ flex: 1, gap: 8 }}>
            <View
              style={{ width: '45%', height: 13, borderRadius: 6, backgroundColor: colors.raised }}
            />
            <View
              style={{ width: '65%', height: 10, borderRadius: 5, backgroundColor: colors.raised }}
            />
          </View>
          <View
            style={{ width: 54, height: 14, borderRadius: 7, backgroundColor: colors.raised }}
          />
        </View>
      ))}
    </View>
  )
}

/** Everything Meter asks the rider to read before ordering, so it is never cut short. */
function FinePrint({ lines }: { lines: string[] }) {
  return (
    <Text style={[type.footnote, { color: colors.secondary, textAlign: 'center', marginTop: 2 }]}>
      {lines.join(' ')}
    </Text>
  )
}

function Stepper({ count, onChange }: { count: number; onChange: (n: number) => void }) {
  const step = (d: number) => {
    const next = Math.min(20, Math.max(1, count + d))
    if (next === count) return
    tick()
    onChange(next)
  }
  return (
    <View
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel="Passengers"
      accessibilityValue={{ text: count + (count === 1 ? ' passenger' : ' passengers') }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => step(e.nativeEvent.actionName === 'increment' ? 1 : -1)}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        height: 36,
        borderRadius: 18,
        backgroundColor: colors.raised,
      }}
    >
      <Pressable
        hitSlop={6}
        onPress={() => step(-1)}
        style={{
          width: 36,
          height: 36,
          alignItems: 'center',
          justifyContent: 'center',
          opacity: count === 1 ? 0.35 : 1,
        }}
      >
        <Icon name={{ ios: 'minus', android: 'remove' }} size={14} />
      </Pressable>
      <Icon name={{ ios: 'person.fill', android: 'person' }} size={14} />
      <Text style={{ color: colors.label, fontSize: 15, fontWeight: '600', marginLeft: 5 }}>
        {count}
      </Text>
      <Pressable
        hitSlop={6}
        onPress={() => step(1)}
        style={{
          width: 36,
          height: 36,
          alignItems: 'center',
          justifyContent: 'center',
          opacity: count === 20 ? 0.35 : 1,
        }}
      >
        <Icon name={{ ios: 'plus', android: 'add' }} size={14} />
      </Pressable>
    </View>
  )
}

/** How the ride is paid, above the button. It opens in place to switch savings or the payment method. */
function Payment({
  title,
  savings,
  picks,
  credit,
  open,
  onToggle,
  onPicks,
  onMethod,
}: {
  title: string
  savings: Savings | null
  picks: Picks
  /** The rider's saved choice for credit, used until they flip the switch here. */
  credit: boolean
  open: boolean
  onToggle: () => void
  onPicks: (next: Picks) => void
  onMethod?: () => void
}) {
  const hasCredit = !!savings && savings.credit_available_minor > 0
  // Only savings that change this ride's price, or ones the rider turned off.
  const uses = (kind: string) => !!savings?.lines.some((l) => l.kind === kind)
  const vouchers = uses('voucher') || picks.voucher_id === null
  const offers = uses('offer') || picks.offer_id === null
  const expands = vouchers || offers || hasCredit
  const line = (kind: string) => {
    const used = savings?.lines.find((l) => l.kind === kind)
    if (!savings || !used) return null
    const amount = '−' + money(used.amount_minor, savings.currency)
    return kind === 'credit'
      ? `${amount} of ${money(savings.credit_available_minor, savings.currency)}`
      : `${used.label} · ${amount}`
  }
  const summary = !savings
    ? null
    : savings.total_savings_minor > 0
      ? `${savings.lines.map((l) => l.label).join(' + ')} · −${money(savings.total_savings_minor, savings.currency)}`
      : expands
        ? 'Savings available'
        : null
  const press = expands ? onToggle : onMethod
  return (
    <>
      <Pressable
        testID="payment"
        accessibilityRole="button"
        accessibilityLabel={['Payment', title, summary].filter(Boolean).join(', ')}
        accessibilityState={expands ? { expanded: open } : undefined}
        disabled={!press}
        onPress={press}
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          gap: 12,
          minHeight: 44,
          paddingHorizontal: 4,
          opacity: pressed ? 0.6 : 1,
        })}
      >
        <Icon name={{ ios: 'creditcard', android: 'credit_card' }} size={22} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text
            numberOfLines={2}
            style={[type.subhead, { color: colors.label, fontWeight: '600' }]}
          >
            {title}
          </Text>
          {summary && (
            <Text numberOfLines={1} style={[type.footnote, { color: colors.secondary }]}>
              {summary}
            </Text>
          )}
        </View>
        {press && (
          <Icon
            name={
              expands
                ? {
                    ios: open ? 'chevron.down' : 'chevron.up',
                    android: open ? 'expand_more' : 'expand_less',
                  }
                : { ios: 'chevron.right', android: 'chevron_right' }
            }
            size={14}
            color={colors.secondary}
          />
        )}
      </Pressable>
      {open && expands && (
        <View
          style={{
            borderRadius: 18,
            backgroundColor: colors.raised,
            overflow: 'hidden',
            marginBottom: 4,
          }}
        >
          {vouchers && (
            <Toggle
              title="Use a voucher"
              subtitle={line('voucher') ?? 'Paying yourself'}
              value={picks.voucher_id !== null}
              onChange={(on) => onPicks({ ...picks, voucher_id: on ? undefined : null })}
            />
          )}
          {offers && (
            <Toggle
              title="Use an offer"
              subtitle={line('offer') ?? 'Not using an offer'}
              value={picks.offer_id !== null}
              onChange={(on) => onPicks({ ...picks, offer_id: on ? undefined : null })}
            />
          )}
          {hasCredit && (
            <Toggle
              title="Use fleet credit"
              subtitle={
                line('credit') ??
                money(savings.credit_available_minor, savings.currency) + ' available'
              }
              value={picks.use_credit ?? credit}
              onChange={(on) => onPicks({ ...picks, use_credit: on })}
            />
          )}
          {onMethod && <Row title="Change payment method" onPress={onMethod} />}
        </View>
      )}
    </>
  )
}
