import { Row, Spacer, Button, FieldGroup, Host, ListItem, Text } from '@expo/ui'
import { router, useFocusEffect } from 'expo-router'
import { useCallback, useState } from 'react'
import { address, type Booking } from '../../src/contracts'
import { report, track } from '../../src/telemetry'
import { useSession } from '../../src/session'

export default function Activity() {
  const { api, fleet, select } = useSession()
  const [list, setList] = useState<Booking[]>()
  const [failed, setFailed] = useState(false)
  const [attempt, retry] = useState(0)
  useFocusEffect(
    useCallback(() => {
      let live = true
      setFailed(false)
      api
        .activity()
        .then((rows) => {
          if (live) {
            setList(rows)
            track('activity_loaded')
          }
        })
        .catch(() => {
          if (live) {
            setFailed(true)
            report('activity_loaded')
          }
        })
      return () => {
        live = false
      }
    }, [api, attempt]),
  )
  return (
    <Host style={{ flex: 1 }} seedColor={fleet.color}>
      <FieldGroup>
        <Text textStyle={{ fontSize: 30, fontWeight: 'bold' }}>Activity</Text>
        {failed && <Text>Couldn’t refresh trips. Check your connection or sign in again.</Text>}
        {!list && !failed && <Text>Loading rides…</Text>}
        {list?.length === 0 && (
          <ListItem onPress={() => router.push('/plan')} supportingText="Plan your first ride">
            No rides yet
          </ListItem>
        )}
        {[true, false].map((active) => {
          const rows = list?.filter((b) => !['completed', 'canceled'].includes(b.status) === active)
          if (!rows?.length) return null
          return (
            <FieldGroup.Section
              key={String(active)}
              title={active ? 'Upcoming and active' : 'Past rides'}
            >
              {rows.map((b) => (
                <ListItem
                  key={b.booking_id}
                  supportingText={
                    new Date(b.scheduled_at).toLocaleString() +
                    ' · ' +
                    b.status.replaceAll('_', ' ')
                  }
                  onPress={() => {
                    select(b)
                    router.push('/details')
                  }}
                >
                  {address(b.dropoff) || address(b.pickup) || 'Ride'}
                </ListItem>
              ))}
            </FieldGroup.Section>
          )
        })}
        <Row>
          <Spacer />
          <Button variant="text" label="Refresh rides" onPress={() => retry(attempt + 1)} />
          <Spacer />
        </Row>
      </FieldGroup>
    </Host>
  )
}
