import { useEffect, useState } from 'react'
import { View } from 'react-native'
import { push, turnOn, usePermission } from '../src/notifications'
import type { Settings, Update } from '../src/push'
import { useOperation, useSession } from '../src/session'
import { Button, Card, Chip, Message, Screen, Section, Toggle } from '../src/ui'

const LIMITS = [1, 2, 3, 7]

export default function NotificationSettings() {
  const { fleet } = useSession()
  const { busy, run } = useOperation()
  const { permission, setPermission, openSettings } = usePermission()
  const [saved, setSaved] = useState<Settings>()
  const [failed, setFailed] = useState(false)
  const [attempt, retry] = useState(0)
  useEffect(() => {
    let active = true
    setFailed(false)
    push
      .load()
      .then((next) => active && setSaved(next))
      .catch(() => active && setFailed(true))
    return () => {
      active = false
    }
  }, [attempt])

  function change(update: Update) {
    if (!saved) return
    const before = saved
    // Show the choice at once, and take it back if it isn't saved.
    setSaved({ ...saved, ...update })
    void run(
      'settings',
      async () => {
        try {
          setSaved(await push.save(update))
        } catch (error) {
          setSaved(before)
          throw error
        }
        // Turning something on means wanting to get it, so ask the phone too.
        if (permission === 'ask' && (update.offers || update.trip_updates)) await turnOn(setPermission)
      },
      'Your choice wasn’t saved. Try again.',
    )
  }
  const enable = () =>
    void run(
      'settings',
      () => turnOn(setPermission),
      'Couldn’t turn on notifications. Check your connection and try again.',
    )

  return (
    <Screen
      header
      footer={
        permission === 'ask' ? (
          <Button label="Turn on notifications" busy={busy} busyLabel="Turning on…" onPress={enable} />
        ) : permission === 'denied' ? (
          <Button label="Open Settings" onPress={openSettings} />
        ) : undefined
      }
    >
      {permission === 'denied' && (
        <Message>Notifications from {fleet.name} are off on this phone. Turn them on in Settings.</Message>
      )}
      {failed && (
        <View style={{ gap: 8 }}>
          <Message tone="error">Couldn’t load your choices.</Message>
          <Button variant="secondary" label="Try again" onPress={() => retry(attempt + 1)} />
        </View>
      )}
      {saved && (
        <>
          <Section title="Your rides">
            <Card>
              <Toggle
                title="Trip updates"
                subtitle="When your driver is assigned, on the way and outside"
                value={saved.trip_updates}
                disabled={busy}
                onChange={(trip_updates) => change({ trip_updates })}
              />
            </Card>
          </Section>
          <Section
            title="Offers"
            footer={'Discounts and reminders from ' + fleet.name + '. Turn them off here at any time.'}
          >
            <Card>
              <Toggle
                title={'Offers from ' + fleet.name}
                subtitle="Send me promotions"
                value={saved.offers}
                disabled={busy}
                onChange={(offers) => change({ offers })}
              />
            </Card>
            {saved.offers && (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {LIMITS.map((limit) => (
                  <Chip
                    key={limit}
                    tone={saved.offers_per_week === limit ? 'accent' : 'neutral'}
                    label={limit === 7 ? 'Up to 7 a week' : limit + ' a week'}
                    accessibilityLabel={
                      'At most ' + limit + ' a week' + (saved.offers_per_week === limit ? ', selected' : '')
                    }
                    onPress={busy ? undefined : () => change({ offers_per_week: limit })}
                  />
                ))}
              </View>
            )}
          </Section>
        </>
      )}
    </Screen>
  )
}
