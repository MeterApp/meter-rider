import { Row, Spacer, Button, FieldGroup, Host, ListItem, TextInput } from '@expo/ui'
import { useState } from 'react'
import { Alert } from 'react-native'
import { useOperation, useSession } from '../src/session'

export default function Places() {
  const { places, save, fleet } = useSession()
  const [address, setAddress] = useState('')
  const { busy, run } = useOperation()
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
  return (
    <Host style={{ flex: 1 }} seedColor={fleet.color}>
      <FieldGroup>
        <FieldGroup.Section title="Add a destination">
          <TextInput
            key={places.length}
            placeholder="Street address, city"
            maxLength={150}
            onChangeText={setAddress}
          />
          <Row>
            <Spacer />
            <Button
              disabled={
                busy ||
                address.trim().length < 3 ||
                places.includes(address.trim()) ||
                places.length >= 5
              }
              label="Save place"
              onPress={() => update([...places, address.trim()])}
            />
            <Spacer />
          </Row>
        </FieldGroup.Section>
        <FieldGroup.Section title="Up to five places on this phone">
          {places.map((p) => (
            <ListItem
              key={p}
              supportingText="Tap to remove"
              onPress={() =>
                Alert.alert('Remove place?', p, [
                  { text: 'Cancel' },
                  {
                    text: 'Remove',
                    style: 'destructive',
                    onPress: () => update(places.filter((v) => v !== p)),
                  },
                ])
              }
            >
              {p}
            </ListItem>
          ))}
        </FieldGroup.Section>
      </FieldGroup>
    </Host>
  )
}
