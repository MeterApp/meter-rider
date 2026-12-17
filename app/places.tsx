import { useState } from 'react'
import { Alert } from 'react-native'
import { useOperation, useSession } from '../src/session'
import { Button, Card, Field, Row, Screen, Section } from '../src/ui'

export default function Places() {
  const { places, save } = useSession()
  const [address, setAddress] = useState('')
  const { busy, run } = useOperation()
  const value = address.trim()
  function update(next: string[]) {
    void run(
      'settings',
      async () => {
        await save(next)
        setAddress('')
      },
      'Could not save your places on this phone.',
    )
  }
  const full = places.length >= 5
  return (
    <Screen
      header
      footer={
        <Button
          label={full ? 'Five places saved' : 'Save place'}
          busy={busy}
          disabled={value.length < 3 || places.includes(value) || full}
          onPress={() => update([...places, value])}
        />
      }
    >
      <Section title="Add a place" footer="Up to five places, stored only on this phone.">
        <Card>
          <Field label="Address" placeholder="Street address, city" value={address} onChangeText={setAddress} maxLength={150} returnKeyType="done" />
        </Card>
      </Section>
      {places.length > 0 && (
        <Section title="Saved">
          <Card>
            {places.map((p) => (
              <Row
                key={p}
                icon={{ ios: 'star.fill', android: 'star' }}
                title={p}
                chevron={false}
                trailing={undefined}
                onPress={() =>
                  Alert.alert('Remove this place?', p, [
                    { text: 'Cancel', style: 'cancel' },
                    { text: 'Remove', style: 'destructive', onPress: () => update(places.filter((v) => v !== p)) },
                  ])
                }
              />
            ))}
          </Card>
        </Section>
      )}
    </Screen>
  )
}
