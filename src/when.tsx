// Pickup time, used on the search and order screens. Part of the kit.
import DateTimePicker from '@expo/ui/community/datetime-picker'
import { useState } from 'react'
import { Platform, Pressable, Text, useColorScheme, View } from 'react-native'
import { soon } from './booking'
import { colors } from './colors'
import { accent, type } from './theme'
import { Card, Chip, Icon, Row, useTheme } from './ui'

/** Shown while the ride is for now. Scheduling swaps it for WhenCard. */
export function WhenChip({ onChange }: { onChange: (when: Date) => void }) {
  return (
    <Chip
      icon={{ ios: 'clock', android: 'schedule' }}
      label="Pick up now"
      accessibilityLabel="Pickup now. Schedule for later"
      onPress={() => onChange(soon())}
    />
  )
}

/** A scheduled pickup: its date and time to change, and a way back to now. */
export function WhenCard({
  when,
  onChange,
}: {
  when: Date
  onChange: (when: Date | null) => void
}) {
  const { brand } = useTheme()
  // The date picker takes a plain color, so it reads the appearance itself.
  const tint = accent(brand, useColorScheme() === 'light' ? 'light' : 'dark')
  const [picker, show] = useState<'date' | 'time'>()
  const now = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Pick up now instead"
      onPress={() => onChange(null)}
      style={({ pressed }) => ({
        width: 44,
        height: 44,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <Icon
        name={{ ios: 'xmark.circle.fill', android: 'cancel' }}
        size={19}
        color={colors.tertiary}
      />
    </Pressable>
  )
  if (Platform.OS === 'ios')
    return (
      <Card>
        <View
          style={{
            paddingLeft: 16,
            paddingRight: 2,
            minHeight: 52,
            flexDirection: 'row',
            alignItems: 'center',
          }}
        >
          <Text style={[type.body, { flex: 1, color: colors.label }]}>Pickup</Text>
          <DateTimePicker
            mode="datetime"
            display="compact"
            value={when}
            minimumDate={new Date()}
            accentColor={tint}
            onValueChange={(_, date) => onChange(date)}
          />
          {now}
        </View>
      </Card>
    )
  return (
    <>
      <Card>
        <Row
          title={when.toLocaleDateString()}
          subtitle="Pickup date"
          onPress={() => show('date')}
          trailing={now}
          chevron={false}
        />
        <Row
          title={when.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
          subtitle="Pickup time"
          onPress={() => show('time')}
          chevron={false}
        />
      </Card>
      {picker && (
        <DateTimePicker
          mode={picker}
          value={when}
          minimumDate={new Date()}
          onDismiss={() => show(undefined)}
          onValueChange={(_, date) => {
            show(undefined)
            onChange(date)
          }}
        />
      )}
    </>
  )
}
