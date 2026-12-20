// Colors the app draws with. They follow the system appearance on their own:
// on iOS every token is a UIKit semantic color (PlatformColor) or a
// DynamicColorIOS pair, so light, dark and Increase Contrast switch live with
// no re-render and no useColorScheme in screens. See docs/design.md.
import { Appearance, DynamicColorIOS, Platform, PlatformColor, type ColorValue } from 'react-native'
import { accent, brandFill, onAccent, palettes, type ColorToken, type Scheme } from './theme'

const ios = Platform.OS === 'ios'
// Android has no dynamic color value, so it takes the appearance at launch.
const launch: Scheme = Appearance.getColorScheme() === 'light' ? 'light' : 'dark'

/** One color per appearance, resolved by the system. */
export function dynamic(light: string, dark: string): ColorValue {
  return ios ? DynamicColorIOS({ light, dark }) : launch === 'light' ? light : dark
}

const system: Partial<Record<ColorToken, string>> = {
  background: 'systemGroupedBackground',
  surface: 'secondarySystemGroupedBackground',
  raised: 'tertiarySystemFill',
  separator: 'opaqueSeparator',
  label: 'label',
  secondary: 'secondaryLabel',
  tertiary: 'tertiaryLabel',
  destructive: 'systemRed',
  link: 'systemBlue',
  success: 'systemGreen',
  warning: 'systemOrange',
}

export const colors = Object.fromEntries(
  (Object.keys(palettes.dark) as ColorToken[]).map((token) => {
    const name = system[token]
    return [token, ios && name ? PlatformColor(name) : dynamic(palettes.light[token], palettes.dark[token])]
  }),
) as Record<ColorToken, ColorValue>

/** The fleet's accent, fill and the labels on them, legible in both appearances. */
export function brandColors(brand: string | null) {
  const pair = (scheme: Scheme) => {
    const tint = accent(brand, scheme)
    const fill = brandFill(brand, scheme)
    return { accent: tint, onAccent: onAccent(tint), fill, onFill: onAccent(fill) }
  }
  const light = pair('light')
  const dark = pair('dark')
  return {
    accent: dynamic(light.accent, dark.accent),
    onAccent: dynamic(light.onAccent, dark.onAccent),
    fill: dynamic(light.fill, dark.fill),
    onFill: dynamic(light.onFill, dark.onFill),
  }
}
