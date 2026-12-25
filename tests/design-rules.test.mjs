// Structural design rules from docs/design.md, checked on every screen's source
// so a new screen can't quietly put its main button under the keyboard.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

function files(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? files(path) : path.endsWith('.tsx') ? [path] : []
  })
}
const screens = files('app').map((path) => ({ path, source: readFileSync(path, 'utf8') }))
// Navigators render other screens; they have no content of their own.
const navigators = new Set([join('app', '(tabs)', '_layout.tsx')])

// The span of each `footer={ ... }` prop, by matching braces.
function footerRanges(source) {
  const ranges = []
  for (let at = source.indexOf('footer={'); at !== -1; at = source.indexOf('footer={', at + 1)) {
    let depth = 0
    for (let i = at + 'footer='.length; i < source.length; i++) {
      if (source[i] === '{') depth++
      else if (source[i] === '}' && --depth === 0) {
        ranges.push([at, i])
        break
      }
    }
  }
  return ranges
}
// Each `<Button ... />` with its props, to tell primary (no variant) from the rest.
function buttons(source) {
  const found = []
  for (let at = source.indexOf('<Button'); at !== -1; at = source.indexOf('<Button', at + 1)) {
    let depth = 0
    let end = at
    for (let i = at; i < source.length; i++) {
      if (source[i] === '{') depth++
      else if (source[i] === '}') depth--
      else if (depth === 0 && source[i] === '>') {
        end = i
        break
      }
    }
    const props = source.slice(at, end)
    found.push({ at, primary: !/\bvariant=/.test(props), line: source.slice(0, at).split('\n').length })
  }
  return found
}

test('every screen is built on Screen, which owns scrolling, keyboard and footer', () => {
  for (const { path, source } of screens) {
    if (navigators.has(path)) continue
    assert.match(source, /<Screen\b/, path + ' must render <Screen>')
  }
})

test('screens never bring their own scroll view, keyboard handling or raw input', () => {
  const banned = ['ScrollView', 'KeyboardAvoidingView', 'TextInput', 'FlatList']
  for (const { path, source } of screens) {
    for (const match of source.matchAll(/import\s*{([^}]*)}\s*from\s*'react-native'/g)) {
      const names = match[1].split(',').map((n) => n.trim())
      for (const name of banned)
        assert.ok(!names.includes(name), path + ' imports ' + name + '; use Screen or Field from src/ui')
    }
    for (const match of source.matchAll(/from\s*'(@expo\/ui[^']*)'/g))
      assert.fail(path + ' imports ' + match[1] + '; use src/ui or src/when')
  }
})

test('a primary button only appears in a Screen footer, above the keyboard', () => {
  for (const { path, source } of screens) {
    const ranges = footerRanges(source)
    for (const b of buttons(source))
      if (b.primary)
        assert.ok(
          ranges.some(([start, end]) => b.at > start && b.at < end),
          path + ':' + b.line + ' has a primary Button outside footer=. Move it to the footer or give it a variant.',
        )
  }
})

// Screens and the kit draw with src/colors, which follows the system's light
// and dark appearance. A literal color or a pinned appearance breaks one of them.
test('screens follow the system appearance instead of hard-coding colors', () => {
  const kit = ['src/ui.tsx', 'src/map.tsx', 'src/when.tsx'].map((path) => ({ path, source: readFileSync(path, 'utf8') }))
  for (const { path, source } of [...screens, ...kit]) {
    const lines = source.split('\n')
    lines.forEach((line, i) => {
      const where = path + ':' + (i + 1)
      assert.doesNotMatch(line, /['"]#[0-9a-f]{3,8}['"]/i, where + ' uses a literal color; use colors from src/colors')
      assert.doesNotMatch(line, /keyboardAppearance=|themeVariant=|StatusBar style="(light|dark)"/, where + ' pins an appearance')
    })
    assert.doesNotMatch(source, /colors[^']*\} from '[./]*src\/theme'|from '\.\/theme'.*colors/, path + ' imports colors from theme; use src/colors')
  }
})

test('booking stays two screens, and rides start through book()', () => {
  for (const { path, source } of screens) {
    for (const [, to] of source.matchAll(/router\.(?:push|navigate|replace)\('(\/(?:plan|order)[^']*)'/g))
      assert.equal(path + ' ' + to, join('app', 'plan.tsx') + ' /order', path + ' opens ' + to + ' itself; use book() from src/booking')
  }
  const order = screens.find((s) => s.path === join('app', 'order.tsx')).source
  assert.match(order, /hero=\{map\}/, 'the order screen shows the route')
  assert.match(order, /openScreen\('details', 'ordered'\)/, 'an ordered ride opens its details')
})

test('screens open with navigate, which ignores a second tap', () => {
  for (const { path, source } of screens)
    assert.doesNotMatch(source, /router\.push\(/, path + ' uses router.push, so a double tap opens the screen twice; use router.navigate')
})

test('the rules above can fail', () => {
  const bad = "<Screen>\n<Button label='Pay' onPress={go} />\n</Screen>"
  assert.equal(footerRanges(bad).length, 0)
  assert.equal(buttons(bad)[0].primary, true)
  const good = "<Screen footer={<Button label='Pay' onPress={() => go({ a: 1 })} />}>\n<Button variant='tertiary' label='Help' onPress={help} />\n</Screen>"
  const [range] = footerRanges(good)
  const [pay, help] = buttons(good)
  assert.ok(pay.primary && pay.at > range[0] && pay.at < range[1])
  assert.equal(help.primary, false)
})
