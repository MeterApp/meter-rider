// Turns a fleet, a language and a slide into one standalone HTML page at an App Store pixel size.
// Runs in Node (render.mjs) and in the browser (studio.html), so it touches no files itself.
import { esc } from './art.mjs'
import { palette } from './color.mjs'
import { normalizeFleet } from './fleet.mjs'
import { DESIGN, LOCALES } from './locales.mjs'
import { SLIDES, device } from './slides.mjs'

export { SLIDES, device }

const flatten = (obj, prefix = '', into = {}) => {
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k
    if (v && typeof v === 'object') flatten(v, key, into)
    else into[key] = v
  }
  return into
}
// Plural forms sit beside their string as key_one, key_two, key_few, key_many or key_other, chosen by
// Intl.PluralRules for a count; the plain key is the fallback.
const PLURAL = /_(zero|one|two|few|many|other)$/
const placeholders = (s) =>
  [...s.matchAll(/\{\{(\w+)\}\}/g)]
    .map((m) => m[1])
    .sort()
    .join(',')

/** Checks a translation against en.json: every key present, the same placeholders. Returns its strings. */
export function checkStrings(source, translated, code) {
  const en = flatten(source)
  if (code === 'en') return en
  const strings = flatten(translated)
  // Languages pluralize differently, so only the plain keys are required.
  const required = Object.keys(en).filter((k) => !PLURAL.test(k))
  const missing = required.filter((k) => typeof strings[k] !== 'string' || !strings[k].trim())
  // A plural form ("seats_many") must belong to a source key and use only its placeholders; it may drop
  // the number, as Arabic does for one and two.
  const plural = Object.keys(strings).filter((k) => PLURAL.test(k))
  const broken = [
    ...required.filter(
      (k) => !missing.includes(k) && placeholders(strings[k]) !== placeholders(en[k]),
    ),
    ...plural.filter((k) => {
      const base = k.replace(PLURAL, '')
      const allowed = new Set(placeholders(en[base] ?? '').split(','))
      return (
        !(base in en) ||
        placeholders(strings[k])
          .split(',')
          .some((p) => p && !allowed.has(p))
      )
    }),
  ]
  if (missing.length || broken.length)
    throw Error(
      [
        `translations/${code}.json is incomplete:`,
        ...missing.map((k) => `  missing ${k}`),
        ...broken.map((k) => `  placeholders differ in ${k}`),
      ].join('\n'),
    )
  return strings
}

// Sample trip dates, fixed so every language shows the same story. UTC so the formatter never shifts them.
const PICKUP = new Date(Date.UTC(2026, 9, 29, 5, 30))
const PAST = [
  new Date(Date.UTC(2026, 9, 24)),
  new Date(Date.UTC(2026, 9, 19)),
  new Date(Date.UTC(2026, 9, 12)),
]

/** Numbers and dates the locale's way. The slides show no prices, ratings or years in service. */
export function values(intl) {
  const day = new Intl.DateTimeFormat(intl, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  })
  const time = new Intl.DateTimeFormat(intl, {
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'UTC',
  })
  return {
    count: (n) => new Intl.NumberFormat(intl, { maximumFractionDigits: 0 }).format(n),
    pickupDay: day.format(PICKUP),
    pickupTime: time.format(PICKUP),
    pastDay: (i) => day.format(PAST[i % PAST.length]),
  }
}

// First names for a second driver when a fleet gives only one.
export const DRIVER_NAMES = [
  'Ana',
  'Dev',
  'Rosa',
  'Kwame',
  'Priya',
  'Luis',
  'Grace',
  'Omar',
  'Nadia',
  'Sam',
  'Lena',
  'Jamal',
  'Mei',
  'Tariq',
  'Elena',
  'Joe',
]

/**
 * The fleet's drivers, at least two. A missing second driver gets a name picked from DRIVER_NAMES by a hash of
 * the fleet and first driver, so it looks random but every render of the same fleet shows the same person.
 */
export function withDrivers(fleet) {
  const given = (fleet.drivers ?? []).filter((d) => d?.name?.trim())
  if (!given.length) throw Error('Name at least one driver.')
  if (given.length >= 2) return given
  let h = 0
  for (const ch of fleet.name + given[0].name) h = (h * 31 + ch.codePointAt(0)) >>> 0
  const names = DRIVER_NAMES.filter((n) => n.toLowerCase() !== given[0].name.trim().toLowerCase())
  return [...given, { name: names[h % names.length], photo: null }]
}

/**
 * Everything a slide needs. `asset` turns a fleet image path into a URL the page can load.
 * Text from the fleet is escaped where it is used; translated strings are escaped here.
 */
export function context({ fleet, strings, code, asset = (p) => p }) {
  const { intl, dir } = LOCALES[code]
  // A Latin name inside right-to-left text keeps its own order when isolated.
  const iso = (s) => (dir === 'rtl' ? `⁨${s}⁩` : s)
  const base = {
    fleet: esc(iso(fleet.name)),
    fleet_short: esc(iso(fleet.short ?? fleet.name)),
    city: esc(iso(fleet.city)),
  }
  const rules = new Intl.PluralRules(intl)
  // `n` picks the plural form, if the language has one for it.
  const t = (key, params = {}, n) => {
    if (!(key in strings)) throw Error(`No string "${key}" in translations/en.json`)
    const form = n == null ? null : `${key}_${rules.select(n)}`
    return esc(strings[form] ?? strings[key]).replace(/\{\{(\w+)\}\}/g, (_, ph) => {
      const value = params[ph] ?? base[ph]
      if (value == null) throw Error(`"${key}" needs a value for {{${ph}}}`)
      return value
    })
  }
  const safe = (p) => (p ? asset(p) : null)
  const v = values(intl)
  return {
    t,
    v,
    fleet: { ...normalizeFleet(fleet), logo: safe(fleet.logo), drivers: withDrivers(fleet) },
    pal: palette(fleet.color),
    asset: safe,
    code,
    intl,
    dir,
  }
}

export function scaleFor(device) {
  const f = device.fit === 'height' ? device.height / DESIGN.height : device.width / DESIGN.width
  return { f, width: device.width / f, height: device.height / f }
}

/** One slide as a standalone page at the device's exact pixel size. */
export function composeSlide({ slide, ctx, device, css }) {
  const { f, width } = scaleFor(device)
  const p = ctx.pal
  const vars = [
    `--W:${device.width}px`,
    `--H:${device.height}px`,
    `--f:${f}`,
    `--w:${width}px`,
    `--brand:${p.brand}`,
    `--on-brand:${p.onBrand}`,
    `--accent:${p.accent}`,
    `--fill:${p.fill}`,
    `--on-fill:${p.onFill}`,
    `--glow:${p.glow}`,
    `--deep:${p.deep}`,
  ].join(';')
  return `<!doctype html>
<html lang="${ctx.intl}"${ctx.dir ? ` dir="${ctx.dir}"` : ''}>
<head><meta charset="utf-8"><title>${esc(slide.id)}</title><style>${css}</style></head>
<body style="${vars}">
<div class="slide slide--${slide.ground}"><div class="stage">
${slide.html(ctx)}
</div></div>
${FIT_SCRIPT}
</body>
</html>
`
}

// Runs in the page before the screenshot. The headline and subtitle keep to their line budget by stepping down
// (to 76 %); text in the phone or a callout that spills out of its box steps down with its row (to 78 %).
// What still does not fit is written to #fit, which render.mjs reads to fail the run.
export const FIT_SCRIPT = `<script>
(() => {
  const problems = [];
  const shrink = (els, test, floor) => {
    const start = els.map((el) => {
      const cs = getComputedStyle(el);
      const size = parseFloat(cs.fontSize);
      return [el, size, parseFloat(cs.lineHeight) || size * 1.2, parseFloat(cs.letterSpacing) || 0];
    });
    for (let k = 1; test() && k >= floor; k -= 0.02)
      for (const [el, size, lh, ls] of start) {
        el.style.fontSize = size * k + "px";
        el.style.lineHeight = lh * k + "px";
        el.style.letterSpacing = ls * k + "px";
      }
    return !test();
  };
  for (const [sel, max] of [[".copy h1", 3], [".copy p", 2]]) {
    const el = document.querySelector(sel);
    if (!el) continue;
    const lines = () => Math.round(el.offsetHeight / parseFloat(getComputedStyle(el).lineHeight));
    if (!shrink([el], () => lines() > max, 0.76)) problems.push(sel + " takes " + lines() + " lines: " + el.textContent);
  }
  // The copy must also end clear of whatever sits below it (driver cards, the fleet list, the phone).
  const copy = document.querySelector(".copy");
  if (copy) {
    const below = [...copy.parentElement.children].filter((el) => el !== copy && el.getBoundingClientRect().top > copy.getBoundingClientRect().top);
    const gap = 24 * parseFloat(getComputedStyle(document.body).getPropertyValue("--f"));
    const collides = () => below.some((el) => copy.getBoundingClientRect().bottom + gap > el.getBoundingClientRect().top);
    if (!shrink([...copy.querySelectorAll("h1, p")], collides, 0.76)) problems.push("the copy runs into the slide below it: " + copy.querySelector("h1").textContent);
  }
  const tol = 2;
  for (const root of document.querySelectorAll("[data-fit-root]")) {
    const boxOf = (node) => {
      let el = node.parentElement;
      while (el !== root && getComputedStyle(el).display.startsWith("inline")) el = el.parentElement;
      return el;
    };
    // Only sideways overflow counts: display type sets line-height near 1, so glyphs always reach past the line box.
    const outside = (a, b) => a.left < b.left - tol || a.right > b.right + tol;
    const spillsOwn = (node) => {
      const r = document.createRange();
      r.selectNodeContents(node);
      return outside(r.getBoundingClientRect(), boxOf(node).getBoundingClientRect());
    };
    const spills = (node) => {
      if (spillsOwn(node)) return true;
      const b = boxOf(node).getBoundingClientRect();
      for (let el = boxOf(node).parentElement; el; el = el.parentElement) {
        if (el !== root && getComputedStyle(el).overflowX === "visible") continue;
        const c = el.getBoundingClientRect();
        if (b.left < c.left - tol || b.right > c.right + tol) return true;
        if (el === root) break;
      }
      return false;
    };
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.textContent.trim() ? 1 : 3) });
    const texts = [];
    while (walker.nextNode()) texts.push(walker.currentNode);
    for (const node of texts) {
      if (!spills(node)) continue;
      const row = spillsOwn(node) ? [node] : texts.filter((n) => boxOf(node).parentElement.contains(n));
      if (!shrink([...new Set(row.map((n) => n.parentElement))], () => spills(node), 0.78)) problems.push("does not fit: " + node.textContent.trim());
    }
  }
  const out = document.createElement("script");
  out.type = "application/json";
  out.id = "fit";
  out.textContent = JSON.stringify(problems);
  document.body.append(out);
})();
</script>`
