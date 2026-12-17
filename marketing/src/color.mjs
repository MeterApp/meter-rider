// The fleet color rules from src/theme.ts, in plain JS so the studio can run them in a browser.
// tests/marketing.test.mjs checks they give the same colors as the app.

const hex = /^#[0-9a-f]{6}$/i
const channels = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16))
function luminance(c) {
  const [r, g, b] = channels(c).map((v) => {
    v /= 255
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
export function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}
function mix(c, toward, amount) {
  return (
    '#' +
    channels(c)
      .map((v) =>
        Math.round(v + (toward - v) * amount)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  )
}
export const isColor = (c) => typeof c === 'string' && hex.test(c)
export const raised = '#2c2c2e'

export function accent(brand) {
  if (!isColor(brand)) return '#FFFFFF'
  let value = brand.toLowerCase()
  for (let step = 1; contrast(value, raised) < 4.5 && step <= 20; step++)
    value = mix(brand, 255, step / 20)
  return value
}
export function brandFill(brand) {
  return isColor(brand) && contrast(brand, '#000000') >= 3 ? brand.toLowerCase() : accent(brand)
}
export function onAccent(fill) {
  return contrast(fill, '#000000') >= contrast(fill, '#ffffff') ? '#000000' : '#ffffff'
}
export function alpha(c, a) {
  const [r, g, b] = channels(isColor(c) ? c : '#ffffff')
  return `rgba(${r}, ${g}, ${b}, ${a})`
}
export const darken = (c, amount) => mix(isColor(c) ? c : '#ffffff', 0, amount)

/** Every color a slide needs from one brand color. */
export function palette(brand) {
  const ground = isColor(brand) ? brand.toLowerCase() : '#1c1c1e'
  const fill = brandFill(brand)
  return {
    brand: ground,
    onBrand: onAccent(ground),
    accent: accent(brand),
    fill,
    onFill: onAccent(fill),
    glow: alpha(ground, 0.38),
    deep: darken(ground, 0.55),
  }
}
