import { router, useNavigation } from 'expo-router'
import { useState } from 'react'
import { useOperation, useSession } from '../src/session'
import { Button, Card, Field, Screen, Section } from '../src/ui'

export default function Preferences() {
  const { note, setNote } = useSession()
  const [value, change] = useState(note)
  const { busy, run } = useOperation()
  const navigation = useNavigation()
  return (
    <Screen
      header
      footer={
        <Button
          label="Save note"
          busy={busy}
          disabled={value.trim() === note}
          onPress={() =>
            void run(
              'settings',
              async () => {
                await setNote(value.trim())
                // The rider may have gone back while it saved.
                if (navigation.isFocused()) router.back()
              },
              'Could not save your note.',
            )
          }
        />
      }
    >
      <Section title="Note for every driver" footer="Saved on this phone. You can edit it before each ride.">
        <Card>
          <Field
            label="Note for every driver"
            multiline
            value={value}
            placeholder="Please text me when you arrive"
            maxLength={300}
            onChangeText={change}
            style={{ minHeight: 120, textAlignVertical: 'top' }}
          />
        </Card>
      </Section>
    </Screen>
  )
}
