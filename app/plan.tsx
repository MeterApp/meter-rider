import { BookingPause } from '../src/ServiceNotice'
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Alert, Pressable, Text, View } from 'react-native'
import { config } from '../src/auth'
import { useTrip } from '../src/booking'
import { colors } from '../src/colors'
import type { Area } from '../src/contracts'
import {
  distance,
  narrowPlaces,
  type Location as Spot,
  type Point,
  type Search,
} from '../src/rides'
import { useOperation, useSession } from '../src/session'
import { type } from '../src/theme'
import { filled, nextSlot, recentPlaces, routeProblem, type Slot, type Spots } from '../src/trip'
import {
  Button,
  Card,
  Chip,
  Field,
  type FieldHandle,
  Icon,
  MapContext,
  Message,
  Row,
  Screen,
  Section,
} from '../src/ui'
import { WhenCard, WhenChip } from '../src/when'
import { useHere } from '../src/where'

const sameText = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()
const firstLine = (place: string) => place.split(',')[0]!
const restOf = (place: string) => place.split(',').slice(1).join(',').trim() || null

/** Suggestions for the field being typed in, after the rider pauses, centred on `near` when known. */
function useSuggestions(query: string, field: Slot | undefined, near: Point | null) {
  const { api } = useSession()
  const [search, setSearch] = useState<
    Search & { query: string; field: Slot; near: Point | null }
  >()
  useEffect(() => {
    if (!field || query.length < 3) return setSearch(undefined)
    void api.prepareSearch()
    const controller = new AbortController()
    const started = performance.now()
    const timer = setTimeout(async () => {
      const found = await api.places(query, near, controller.signal)
      if (controller.signal.aborted) return
      if (__DEV__ && config && !found.unavailable)
        console.debug(
          'Place search including debounce (ms)',
          Math.round(performance.now() - started),
        )
      setSearch((previous) => ({
        ...found,
        field,
        query,
        near,
        places:
          found.unavailable && previous?.field === field && previous.near === near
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
    return { places: [], area: null, unavailable: false, searching: query.length >= 3 }
  if (query === search.query) return { ...search, searching: false }
  return {
    places: narrowPlaces(search.query, search.places, query),
    area: null,
    unavailable: false,
    searching: true,
  }
}

/**
 * Where to? The keyboard is up from the start, each pick moves to the next
 * empty field, and the last one opens the order screen. With `edit` it changes
 * one place on an open order and goes back to it.
 */
export default function Plan() {
  const { fleet } = useSession()
  if (fleet.availability === 'paused') return <BookingPause header />
  return <PlanForm />
}

function PlanForm() {
  const { api, places } = useSession()
  const { trip, change } = useTrip()
  const { edit } = useLocalSearchParams<{ edit?: Slot }>()
  // Kept here until the route is complete, so going back leaves an open order as it was.
  const [spots, setSpots] = useState<Spots>(trip.spots)
  const [showStop, setShowStop] = useState(edit === 'stop' || filled(trip.spots.stop))
  const start = edit ?? nextSlot(trip.spots) ?? 'dropoff'
  const [focus, setFocus] = useState<Slot>(start)
  // Until the rider edits a field it just focused, the list shows where to start, not a search for its old text.
  const [edited, setEdited] = useState(false)
  const { here, request } = useHere()
  const { busy, run } = useOperation()
  const atHere = here.status === 'on' && spots.pickup === here.place
  const typed = edited ? spots[focus] : ''
  const query = typeof typed === 'string' ? typed.trim() : ''
  const near = here.status === 'on' ? here.place : null
  const search = useSuggestions(query, focus, near)
  // The area Meter last searched around, kept for the map card between searches.
  const [area, setArea] = useState<Area | null>(null)
  useEffect(() => {
    if (search.area) setArea(search.area)
  }, [search.area])
  const [rides, setRides] = useState<Parameters<typeof recentPlaces>[0]>([])
  useEffect(() => {
    let live = true
    api
      .activity()
      .then((list) => live && setRides(list))
      .catch(() => undefined)
    return () => {
      live = false
    }
  }, [api])
  const recent = recentPlaces(rides, places)

  const fields = useRef<Partial<Record<Slot, FieldHandle | null>>>({})
  // The field being typed in, updated at once (state lags a render). When focus
  // moves on, iOS can send the typed text again; a field that isn't focused
  // ignores it, so a picked place isn't overwritten.
  const typing = useRef<Slot | undefined>(undefined)
  // A stop the rider just added takes the keyboard as it appears.
  const adding = useRef(false)

  // Coming back from the order screen: show what it has now, ready to type.
  const seen = useRef(false)
  const latest = useRef(trip.spots)
  latest.current = trip.spots
  useFocusEffect(
    useCallback(() => {
      if (!seen.current) {
        seen.current = true
        return
      }
      setSpots(latest.current)
      setShowStop(filled(latest.current.stop))
      setEdited(false)
      const timer = setTimeout(() => fields.current.dropoff?.focus(), 350)
      return () => clearTimeout(timer)
    }, []),
  )

  const left = useRef(false)
  function done(next: Spots) {
    // A double tap on a place must not go back twice.
    if (left.current) return
    const problem = routeProblem(next, trip.when)
    if (problem) return Alert.alert('Check your trip', problem)
    typing.current = undefined
    change({ spots: next })
    if (edit) {
      left.current = true
      router.back()
    } else router.navigate('/order')
  }
  /** Fills a field, then moves to the next empty one or on to the order. */
  function pick(place: Spot, slot = focus) {
    typing.current = undefined
    const next = { ...spots, [slot]: place }
    setSpots(next)
    setEdited(false)
    const empty = nextSlot(next)
    if (empty) fields.current[empty]?.focus()
    else done(next)
  }
  // Once the rider's position is known, it is the pickup unless they chose one.
  useEffect(() => {
    if (here.status !== 'on' || filled(spots.pickup)) return
    const next = { ...spots, pickup: here.place }
    setSpots(next)
    if (edited && focus !== 'pickup') return
    // A saved place was the destination, so there is nothing left to ask.
    if (!nextSlot(next)) done(next)
    else fields.current.dropoff?.focus()
  }, [here])
  function pickupHere() {
    if (here.status === 'on') return pick(here.place, 'pickup')
    void run(
      'location_requested',
      request,
      'Couldn’t find your location. Enter your pickup instead.',
    )
  }
  function addStop() {
    adding.current = true
    setShowStop(true)
  }
  function removeStop() {
    adding.current = false
    setShowStop(false)
    setSpots((s) => ({ ...s, stop: '' }))
    setEdited(false)
    fields.current.dropoff?.focus()
  }

  const slots: { slot: Slot; label: string; placeholder: string }[] = [
    {
      slot: 'pickup',
      label: 'Pickup',
      placeholder:
        here.status === 'checking' ? 'Finding where you are…' : 'Pickup address or place',
    },
    ...(showStop ? [{ slot: 'stop' as const, label: 'Stop', placeholder: 'Add a stop' }] : []),
    { slot: 'dropoff', label: 'Destination', placeholder: 'Where to?' },
  ]
  const shown = (slot: Slot) => {
    if (slot === 'pickup' && atHere) return 'Current location'
    const v = spots[slot]
    return typeof v === 'string' ? v : v.name
  }
  const results = search.places
    .map((p) => ({ place: p, away: near ? distance(near, p) : null }))
    .sort((a, b) => (a.away && b.away ? a.away.km - b.away.km : 0))
  const known = [
    ...places.map((place) => ({ place, saved: true })),
    ...recent.map((place) => ({ place, saved: false })),
  ]
  const matches = known.filter(
    ({ place }) =>
      place.toLowerCase().includes(query.toLowerCase()) &&
      !results.some((r) => sameText(r.place.address, place)),
  )
  const exact = results.some(
    (r) => sameText(r.place.address, query) || sameText(r.place.name, query),
  )
  const lookingAt =
    here.status === 'on'
      ? `Nearest to you first · ${here.area}`
      : area
        ? `Around ${area.label}${area.approximate ? ' · approximate' : ''}`
        : null
  /** Return takes the first result when it starts with what was typed, else the typed text. */
  function submit(value: string) {
    // From the event, since a quick Return can arrive before the last letters are in state.
    const query = edited || value !== shown(focus) ? value.trim() : ''
    if (query.length < 3) return nextSlot(spots) ? undefined : done(spots)
    const top = results[0]?.place
    const begins =
      top && [top.name, top.address].some((t) => t.toLowerCase().startsWith(query.toLowerCase()))
    pick(begins ? top : query)
  }
  const precise = (
    <Chip
      tone="link"
      icon={{ ios: 'location.fill', android: 'my_location' }}
      label={here.status === 'off' && here.blocked ? 'Turn on in Settings' : 'Use precise location'}
      onPress={busy ? undefined : pickupHere}
    />
  )
  // Nothing half-typed and both ends known: the rider can carry on without picking again.
  const ready = !nextSlot(spots) && query === ''

  return (
    <>
      <Stack.Screen
        options={{
          title: edit
            ? 'Change your trip'
            : trip.quote
              ? 'Get a quote'
              : trip.when
                ? 'Reserve a ride'
                : 'Where to?',
        }}
      />
      <Screen
        header
        footer={
          ready ? (
            <Button
              testID="rides"
              label={edit ? 'Update trip' : 'See rides'}
              onPress={() => done(spots)}
            />
          ) : undefined
        }
      >
        <View
          style={{
            flexDirection: 'row',
            gap: 12,
            paddingVertical: 4,
            paddingLeft: 14,
            paddingRight: 4,
            borderRadius: 22,
            backgroundColor: colors.surface,
          }}
        >
          <View style={{ width: 12, alignItems: 'center', paddingVertical: 20 }}>
            {slots.map((s, i) => (
              <View key={s.slot} style={{ flex: i ? 1 : 0, alignItems: 'center' }}>
                {i > 0 && (
                  <View
                    style={{
                      width: 2,
                      flex: 1,
                      minHeight: 20,
                      backgroundColor: colors.separator,
                      marginVertical: 4,
                    }}
                  />
                )}
                <View
                  style={{
                    width: s.slot === 'stop' ? 8 : 11,
                    height: s.slot === 'stop' ? 8 : 11,
                    borderRadius: s.slot === 'dropoff' ? 2 : 6,
                    borderWidth: 2,
                    borderColor: colors.label,
                  }}
                />
              </View>
            ))}
          </View>
          <View style={{ flex: 1 }}>
            {slots.map((s, i) => (
              <View
                key={s.slot}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  borderTopWidth: i ? 0.5 : 0,
                  borderTopColor: colors.separator,
                }}
              >
                <Field
                  testID={'field-' + s.slot}
                  label={s.label}
                  placeholder={s.placeholder}
                  value={shown(s.slot)}
                  onChangeText={(text) => {
                    if (typing.current !== s.slot) return
                    setEdited(true)
                    setSpots((v) => ({ ...v, [s.slot]: text }))
                  }}
                  ref={(input) => {
                    fields.current[s.slot] = input
                  }}
                  onFocus={() => {
                    typing.current = s.slot
                    setEdited(false)
                    setFocus(s.slot)
                    // iOS puts the caret where a filled field is tapped, ignoring selectTextOnFocus; select the text after the tap lands.
                    const length = shown(s.slot).length
                    if (length)
                      setTimeout(() => fields.current[s.slot]?.setSelection(0, length), 80)
                  }}
                  clearButtonMode="while-editing"
                  onSubmitEditing={(e) => submit(e.nativeEvent.text)}
                  submitBehavior="submit"
                  selectTextOnFocus
                  autoFocus={s.slot === start || (s.slot === 'stop' && adding.current)}
                  returnKeyType={nextSlot({ ...spots, [s.slot]: 'filled' }) ? 'next' : 'go'}
                  maxLength={300}
                  autoCorrect={false}
                  style={{
                    flex: 1,
                    minHeight: 44,
                    marginVertical: 2,
                    paddingVertical: 8,
                    paddingHorizontal: 10,
                    borderRadius: 12,
                    backgroundColor: focus === s.slot ? colors.raised : undefined,
                    ...(s.slot === 'pickup' && atHere ? { color: colors.link } : {}),
                  }}
                />
                {s.slot === 'stop' ? (
                  <IconButton
                    label="Remove stop"
                    icon={{ ios: 'minus', android: 'remove' }}
                    onPress={removeStop}
                  />
                ) : s.slot === 'dropoff' && !showStop ? (
                  <IconButton
                    label="Add a stop"
                    icon={{ ios: 'plus', android: 'add' }}
                    onPress={addStop}
                  />
                ) : (
                  <View style={{ width: 44 }} />
                )}
              </View>
            ))}
          </View>
        </View>

        {query.length < 3 && !edit && (
          <>
            {trip.when ? (
              <WhenCard when={trip.when} onChange={(when) => change({ when })} />
            ) : (
              <View style={{ flexDirection: 'row' }}>
                <WhenChip onChange={(when) => change({ when })} />
              </View>
            )}
          </>
        )}

        {query.length >= 3 && (
          <View style={{ gap: 8 }}>
            {lookingAt && (
              <View
                style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginHorizontal: 4 }}
              >
                <Icon
                  name={{
                    ios: near ? 'location.fill' : 'circle.dashed',
                    android: near ? 'my_location' : 'radio_button_unchecked',
                  }}
                  size={12}
                  color={near ? colors.link : colors.secondary}
                />
                <Text style={[type.footnote, { color: colors.secondary }]}>{lookingAt}</Text>
              </View>
            )}
            {matches.length > 0 && <Card>{matches.map(knownRow)}</Card>}
            {search.unavailable && (
              <Message>Suggestions paused. Enter the full address, including the city.</Message>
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
                <Text
                  style={[
                    type.footnote,
                    { color: colors.label, alignSelf: 'flex-end', margin: 12 },
                  ]}
                >
                  Google Maps
                </Text>
              )}
              {!exact && (
                <Row
                  icon={{ ios: 'text.cursor', android: 'edit_location' }}
                  title={`Use “${query}”`}
                  subtitle={
                    search.searching
                      ? 'Searching…'
                      : 'Meter finds the exact spot when it prices your ride.'
                  }
                  chevron={false}
                  onPress={() => pick(query)}
                />
              )}
            </Card>
          </View>
        )}

        {query.length < 3 && (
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
            {known.length > 0 && (
              <Section title={places.length ? 'Your places' : 'Recent'}>
                <Card>{known.map(knownRow)}</Card>
              </Section>
            )}
            {here.status === 'on' ? (
              !known.length && (
                <MapContext
                  mark="precise"
                  title={`Near ${here.area}`}
                  subtitle="Places closest to you come first."
                />
              )
            ) : here.status === 'checking' ? (
              <MapContext
                mark="none"
                title="Finding where you are…"
                subtitle="You can type an address now."
              />
            ) : area ? (
              <MapContext
                mark={area.approximate ? 'approximate' : 'precise'}
                title={`Around ${area.label}`}
                subtitle={
                  area.approximate
                    ? 'Approximate, from your network. Search starts here.'
                    : 'Search starts here.'
                }
                action={precise}
              />
            ) : (
              <MapContext
                mark="none"
                title="Location is off"
                subtitle="Turn it on to fill in your pickup and see the closest places first."
                action={precise}
              />
            )}
          </>
        )}
      </Screen>
    </>
  )

  function knownRow({ place, saved }: { place: string; saved: boolean }) {
    return (
      <Row
        key={place}
        icon={
          saved
            ? { ios: 'star.fill', android: 'star' }
            : { ios: 'clock.arrow.circlepath', android: 'history' }
        }
        title={firstLine(place)}
        match={query}
        subtitle={restOf(place)}
        chevron={false}
        onPress={() => pick(place)}
      />
    )
  }
}

function IconButton({
  label,
  icon,
  onPress,
}: {
  label: string
  icon: React.ComponentProps<typeof Icon>['name']
  onPress: () => void
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => ({
        width: 44,
        height: 44,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <Icon name={icon} size={17} />
    </Pressable>
  )
}
