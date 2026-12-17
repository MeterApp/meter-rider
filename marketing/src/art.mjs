// Drawn stand-ins for fleet photos: side-view cars by body type, driver initials and a logo monogram.
// A fleet that supplies `image`, `photo` or `logo` gets its own picture instead.

export const esc = (s) =>
  String(s).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  )

// Facing right, on a 400 × 160 canvas, wheels at x 92 and 306 on y 130.
const ARCH = 'L338,130 A34,34 0 0 0 274,130 L124,130 A34,34 0 0 0 60,130'
const BODIES = {
  sedan: {
    body: `M18,124 L18,100 Q18,88 32,86 L112,84 Q140,50 168,46 L246,46 Q272,48 318,86 L366,92 Q386,96 386,112 L386,124 Q386,130 380,130 ${ARCH} L24,130 Q18,130 18,124 Z`,
    glass: ['M126,84 Q148,57 172,55 L206,55 L206,84 Z', 'M214,55 L242,55 Q262,57 298,84 L214,84 Z'],
    belt: 92,
    light: 100,
    door: 210,
  },
  executive: {
    body: `M14,122 L14,102 Q14,90 30,88 L120,84 Q150,52 180,48 L254,48 Q282,50 326,86 L370,92 Q390,96 390,112 L390,122 Q390,130 382,130 ${ARCH} L22,130 Q14,130 14,122 Z`,
    glass: ['M134,84 Q158,58 184,56 L218,56 L218,84 Z', 'M226,56 L252,56 Q274,58 306,84 L226,84 Z'],
    belt: 94,
    light: 102,
    door: 222,
    chrome: true,
  },
  suv: {
    body: `M16,124 L16,70 Q16,58 30,56 L58,54 Q76,32 100,30 L256,30 Q282,32 316,74 L368,84 Q388,90 388,110 L388,124 Q388,130 382,130 ${ARCH} L22,130 Q16,130 16,124 Z`,
    glass: [
      'M64,70 Q80,42 102,39 L150,39 L150,70 Z',
      'M158,39 L216,39 L216,70 L158,70 Z',
      'M224,39 L254,39 Q276,41 302,70 L224,70 Z',
    ],
    belt: 80,
    light: 94,
    door: 154,
  },
  van: {
    body: `M14,124 L14,40 Q14,24 30,22 L270,22 Q296,24 330,70 L372,82 Q390,88 390,108 L390,124 Q390,130 384,130 ${ARCH} L20,130 Q14,130 14,124 Z`,
    glass: [
      'M30,36 L110,36 L110,70 L30,70 Z',
      'M118,36 L198,36 L198,70 L118,70 Z',
      'M206,36 L266,36 Q288,38 314,70 L206,70 Z',
    ],
    belt: 80,
    light: 92,
    door: 202,
  },
}

let cars = 0
/** A car on its shadow. `paint` is the body color; `livery` draws a stripe in the fleet color. */
export function carArt({
  body = 'sedan',
  paint = '#d8dce0',
  livery = null,
  image = null,
  label = '',
} = {}) {
  if (image) return `<img class="car-img" src="${esc(image)}" alt="${esc(label)}">`
  const b = BODIES[body] ?? BODIES.sedan
  const id = `car${++cars}`
  const wheel = (x) =>
    `<circle cx="${x}" cy="130" r="27" fill="#101012"/><circle cx="${x}" cy="130" r="17" fill="#9a9ea4"/><circle cx="${x}" cy="130" r="17" fill="none" stroke="#5b5f64" stroke-width="2" stroke-dasharray="4 5"/><circle cx="${x}" cy="130" r="6" fill="#3a3a3c"/>`
  return `<svg class="car" viewBox="0 0 400 164" role="img" aria-label="${esc(label)}">
<defs><clipPath id="${id}"><path d="${b.body}"/></clipPath><clipPath id="${id}g">${b.glass.map((d) => `<path d="${d}"/>`).join('')}</clipPath></defs>
<ellipse cx="202" cy="150" rx="186" ry="10" fill="#000" opacity=".35"/>
<path d="${b.body}" fill="${esc(paint)}"/>
<g clip-path="url(#${id})"><rect x="0" y="${b.belt + 22}" width="400" height="60" fill="#000" opacity=".22"/><rect x="0" y="0" width="400" height="${b.belt - 30}" fill="#fff" opacity=".12"/></g>
<path d="M40,${b.belt} L362,${b.belt}" stroke="#fff" stroke-opacity=".35" stroke-width="2"/>
${livery ? `<path d="M34,${b.belt + 8} L366,${b.belt + 8}" stroke="${esc(livery)}" stroke-width="9" stroke-linecap="round"/>` : ''}
${b.glass.map((d) => `<path d="${d}" fill="#18222c"/>`).join('')}
<g clip-path="url(#${id}g)"><path d="M150,0 L210,0 L150,140 L90,140 Z M232,0 L250,0 L190,140 L172,140 Z" fill="#fff" opacity=".16"/></g>
<path d="M${b.door},${b.belt - 6} L${b.door},124" stroke="#000" stroke-opacity=".25" stroke-width="2"/>
${b.chrome ? `<path d="M120,${b.belt + 22} L350,${b.belt + 22}" stroke="#e5e5ea" stroke-opacity=".7" stroke-width="3"/>` : ''}
<ellipse cx="376" cy="${b.light}" rx="8" ry="4.5" fill="#fff6d6"/>
<ellipse cx="22" cy="${b.light - 4}" rx="4" ry="6" fill="#ff453a"/>
${wheel(92)}${wheel(306)}
</svg>`
}

const initials = (name) => [...String(name).trim()][0]?.toUpperCase() ?? '?'

/** A driver's photo, or their initial on the fleet color. */
export function avatar(driver, size) {
  const style = `width:${size}px;height:${size}px;font-size:${Math.round(size * 0.44)}px`
  return driver.photo
    ? `<img class="avatar" style="${style}" src="${esc(driver.photo)}" alt="">`
    : `<span class="avatar" style="${style}">${esc(initials(driver.name))}</span>`
}

/** The fleet's logo, or a monogram on its color. */
export function logo(fleet, size) {
  const style = `width:${size}px;height:${size}px;border-radius:${Math.round(size * 0.24)}px;font-size:${Math.round(size * 0.52)}px`
  return fleet.logo
    ? `<img class="logo" style="${style}" src="${esc(fleet.logo)}" alt="">`
    : `<span class="logo logo--mono" style="${style}">${esc(initials(fleet.name))}</span>`
}

// SF Symbol stand-ins, 24 × 24, filled with currentColor.
const PATHS = {
  search:
    '<circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" stroke-width="2.4"/><path d="M15.5 15.5l5 5" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>',
  calendar:
    '<rect x="3" y="5" width="18" height="16" rx="3.5"/><rect x="5" y="10" width="14" height="9" rx="1.5" fill="#000" opacity=".55"/><rect x="7" y="2.5" width="2.4" height="5" rx="1.2"/><rect x="14.6" y="2.5" width="2.4" height="5" rx="1.2"/>',
  car: '<path d="M5.5 10.5l1.7-4.3A2.5 2.5 0 019.5 4.6h5a2.5 2.5 0 012.3 1.6l1.7 4.3A2.5 2.5 0 0121 13v4.5a1.5 1.5 0 01-1.5 1.5H19v1a1.5 1.5 0 01-3 0v-1H8v1a1.5 1.5 0 01-3 0v-1h-.5A1.5 1.5 0 013 17.5V13a2.5 2.5 0 012.5-2.5z"/><path d="M7.6 10.5l1.2-3.2c.2-.5.6-.8 1.1-.8h4.2c.5 0 .9.3 1.1.8l1.2 3.2z" fill="#000" opacity=".45"/><circle cx="7" cy="14.5" r="1.4" fill="#000" opacity=".55"/><circle cx="17" cy="14.5" r="1.4" fill="#000" opacity=".55"/>',
  clock:
    '<circle cx="12" cy="12" r="9.5"/><path d="M12 6.5V12l3.5 2.2" fill="none" stroke="#000" stroke-width="2" stroke-linecap="round" opacity=".7"/>',
  doc: '<path d="M6.5 2.5h7l5 5v12a2 2 0 01-2 2h-10a2 2 0 01-2-2v-15a2 2 0 012-2z"/><path d="M8 12h8M8 15.5h8M8 19h5" stroke="#000" stroke-width="1.6" opacity=".55"/>',
  phone:
    '<path d="M6.6 2.8l2.6-.6a1.3 1.3 0 011.5.8l1.3 3.2a1.3 1.3 0 01-.4 1.5L10 9a12 12 0 005 5l1.3-1.6a1.3 1.3 0 011.5-.4l3.2 1.3a1.3 1.3 0 01.8 1.5l-.6 2.6a1.3 1.3 0 01-1.3 1C11 18.4 5.6 13 5.6 4.1a1.3 1.3 0 011-1.3z"/>',
  pin: '<path d="M12 2a7 7 0 017 7c0 5-7 13-7 13S5 14 5 9a7 7 0 017-7z"/><circle cx="12" cy="9" r="2.6" fill="#000" opacity=".55"/>',
  star: '<path d="M12 2.5l2.9 6 6.6.8-4.9 4.6 1.3 6.5L12 17.2l-5.9 3.2 1.3-6.5-4.9-4.6 6.6-.8z"/>',
  house: '<path d="M3 11.2L12 3.5l9 7.7V20a1 1 0 01-1 1h-5v-6h-6v6H4a1 1 0 01-1-1z"/>',
  grid: '<rect x="3" y="3" width="8" height="8" rx="2.2"/><rect x="13" y="3" width="8" height="8" rx="2.2"/><rect x="3" y="13" width="8" height="8" rx="2.2"/><rect x="13" y="13" width="8" height="8" rx="2.2"/>',
  person:
    '<circle cx="12" cy="7.5" r="4.5"/><path d="M3.5 21c0-4.7 3.8-7.5 8.5-7.5s8.5 2.8 8.5 7.5z"/>',
  chevron:
    '<path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>',
  back: '<path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>',
  pencil: '<path d="M4 20l1-4.5L15.5 5a2 2 0 012.8 0l.7.7a2 2 0 010 2.8L8.5 19z"/>',
  check:
    '<circle cx="12" cy="12" r="10"/><path d="M7.5 12.3l3 3 6-6.3" fill="none" stroke="#000" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>',
  location: '<path d="M21 3L3 10.5l7.5 3 3 7.5z"/>',
  receipt:
    '<path d="M5 2.5h14v19l-2.3-1.5-2.4 1.5-2.3-1.5-2.3 1.5-2.4-1.5L5 21.5z"/><path d="M8 8h8M8 11.5h8M8 15h5" stroke="#000" stroke-width="1.6" opacity=".55"/>',
  plane:
    '<path d="M21 15.5v-2l-8-5V3.5a1.5 1.5 0 00-3 0V8.5l-8 5v2l8-2.5V18l-2 1.5V21l3.5-1 3.5 1v-1.5L13 18v-5z"/>',
  store:
    '<path d="M3 9.5L4.6 4a1.5 1.5 0 011.4-1h12a1.5 1.5 0 011.4 1L21 9.5a3 3 0 01-6 0 3 3 0 01-6 0 3 3 0 01-6 0z"/><path d="M4.5 12.5V20a1 1 0 001 1h4.5v-5h4v5h4.5a1 1 0 001-1v-7.5a4.6 4.6 0 01-4.5-.6 4.6 4.6 0 01-5 0 4.6 4.6 0 01-5.5.6z"/>',
  seat: '<circle cx="12" cy="6" r="3.2"/><path d="M6 21v-5a6 6 0 0112 0v5z"/>',
}
export const icon = (name, cls = '') =>
  `<svg class="ic ${cls}" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${PATHS[name]}</svg>`
