// Dark-mode tokens and the fleet accent rules. See docs/design.md.

export const colors = {
  background: '#000000',
  surface: '#1C1C1E',
  raised: '#2C2C2E',
  separator: '#38383A',
  label: '#FFFFFF',
  secondary: 'rgba(235,235,245,0.6)',
  tertiary: 'rgba(235,235,245,0.3)',
  destructive: '#FF453A',
  link: '#0A84FF',
  success: '#30D158',
} as const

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
// 4.5:1 on the darkest raised surface, so dark brand colors are lightened
// toward white just enough. No brand color falls back to white.
export function accent(brand: string | null) {
  if (!brand || !hex.test(brand)) return colors.label
  let value = brand.toLowerCase()
  for (let step = 1; contrast(value, colors.raised) < 4.5 && step <= 20; step++)
    value = mix(brand, 255, step / 20)
  return value
}

// The brand color as a fill (primary buttons, badges) stays exact when it
// stands out from the black background at 3:1; otherwise the legible accent.
export function brandFill(brand: string | null) {
  return brand && hex.test(brand) && contrast(brand, colors.background) >= 3
    ? brand.toLowerCase()
    : accent(brand)
}

// Label color on an accent fill: whichever of black or white reads better.
export function onAccent(fill: string) {
  return contrast(fill, '#000000') >= contrast(fill, '#FFFFFF') ? '#000000' : '#FFFFFF'
}
