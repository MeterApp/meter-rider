import { Row, Spacer, Button, FieldGroup, Host, TextInput, Text } from '@expo/ui'
import { router } from 'expo-router'
import { useState } from 'react'
import { useOperation, useSession } from '../src/session'

export default function Preferences() {
  const { note, setNote, fleet } = useSession()
  const [value, change] = useState(note)
  const { busy, run } = useOperation()
  return (
    <Host style={{ flex: 1 }} seedColor={fleet.color}>
      <FieldGroup>
        <FieldGroup.Section title="Note for every driver">
          <TextInput
            multiline
            defaultValue={note}
            placeholder="Please text me when you arrive"
            maxLength={300}
            onChangeText={change}
          />
          <FieldGroup.SectionFooter>
            <Text>Saved on this phone. You can edit the note before each ride.</Text>
          </FieldGroup.SectionFooter>
        </FieldGroup.Section>
        <Row>
          <Spacer />
          <Button
            label="Save"
            disabled={busy}
            onPress={() =>
              void run(
                'settings',
                async () => {
                  await setNote(value.trim())
                  router.back()
                },
                'Could not save your note.',
              )
            }
          />
          <Spacer />
        </Row>
      </FieldGroup>
    </Host>
  )
}
