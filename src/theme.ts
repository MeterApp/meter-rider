// Light and dark palettes and the fleet accent rules. See docs/design.md.

export type Scheme = 'light' | 'dark'

// The stock iOS grouped palette for each appearance, as plain hex so the
// contrast rules below (and Node tests) can use it. On iOS the app draws with
// the system's own semantic colors (src/colors.ts); these values match them.
export const palettes = {
  dark: {
    background: '#000000', // systemGroupedBackground
    surface: '#1C1C1E', // secondarySystemGroupedBackground
    raised: '#2C2C2E', // tertiarySystemFill over a surface
    separator: '#38383A', // opaqueSeparator
    label: '#FFFFFF',
    secondary: 'rgba(235,235,245,0.6)',
    tertiary: 'rgba(235,235,245,0.3)',
    destructive: '#FF453A',
    link: '#0A84FF',
    success: '#30D158',
    warning: '#FF9F0A',
    map: '#16191D',
    road: '#2A3038',
    mapChip: 'rgba(0,0,0,0.72)', // a caption over the map
    onLink: '#FFFFFF', // labels on blue, and the location dot's rim
  },
  light: {
    background: '#F2F2F7',
    surface: '#FFFFFF',
    raised: '#E5E5EA',
    separator: '#C6C6C8',
    label: '#000000',
    secondary: 'rgba(60,60,67,0.6)',
    tertiary: 'rgba(60,60,67,0.3)',
    destructive: '#FF3B30',
    link: '#007AFF',
    success: '#34C759',
    warning: '#FF9500',
    map: '#E4E8EE',
    road: '#FFFFFF',
    mapChip: 'rgba(255,255,255,0.85)',
    onLink: '#FFFFFF',
  },
} as const satisfies Record<Scheme, Record<string, string>>
export type ColorToken = keyof typeof palettes.dark

export const radius = { card: 22, control: 14, sheet: 28 } as const
export const space = { screen: 16, gap: 10, section: 22 } as const
export const type = {
  largeTitle: { fontSize: 34, fontWeight: '700', letterSpacing: -0.4 },
  title: { fontSize: 26, fontWeight: '700', letterSpacing: -0.4 },
  section: { fontSize: 22, fontWeight: '700' },
  headline: { fontSize: 17, fontWeight: '600' },
  body: { fontSize: 17, fontWeight: '400' },
  subhead: { fontSize: 15, fontWeight: '400' },
  footnote: { fontSize: 13, fontWeight: '400' },
} as const

const hex = /^#[0-9a-f]{6}$/i
function channels(color: string) {
  return [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16))
}
function luminance(color: string) {
  const [r = 0, g = 0, b = 0] = channels(color).map((c) => {
    const v = c / 255
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
export function contrast(a: string, b: string) {
  const [hi = 0, lo = 0] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}
function mix(color: string, toward: number, amount: number) {
  return (
    '#' +
    channels(color)
      .map((c) =>
        Math.round(c + (toward - c) * amount)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  )
}

// The fleet color is the app's only accent. As text and icons it must read at
// 4.5:1 on the raised surface of the given appearance, so a brand color that
// is too dark for dark mode is lightened toward white (too light for light
// mode, darkened toward black) just enough. No brand color falls back to the
// label color: white in dark mode, black in light mode.
export function accent(brand: string | null, scheme: Scheme = 'dark') {
  const p = palettes[scheme]
  if (!brand || !hex.test(brand)) return p.label
  const toward = scheme === 'dark' ? 255 : 0
  let value = brand.toLowerCase()
  for (let step = 1; contrast(value, p.raised) < 4.5 && step <= 20; step++)
    value = mix(brand, toward, step / 20)
  return value
}

// The brand color as a fill (primary buttons, badges) stays exact when it
// stands out from the background at 3:1; otherwise the legible accent.
export function brandFill(brand: string | null, scheme: Scheme = 'dark') {
  return brand && hex.test(brand) && contrast(brand, palettes[scheme].background) >= 3
    ? brand.toLowerCase()
    : accent(brand, scheme)
}

// Label color on an accent fill: whichever of black or white reads better.
export function onAccent(fill: string) {
  return contrast(fill, '#000000') >= contrast(fill, '#FFFFFF') ? '#000000' : '#FFFFFF'
}
