// The App Store slides, in gallery order. Each lays out a 1320 × 2868 stage; the ground fills the canvas.
// `ground` is 'brand' (the exact fleet color) or 'dark' (black lit by the fleet color).
import { avatar, carArt, esc, icon, logo } from './art.mjs'
import { pickVehicles } from './fleet.mjs'
import { SCREENS } from './screens.mjs'

/** A phone showing one screen. x, y place its top-left corner on the stage; s scales the 426 × 880 device. */
export function device(c, screen, { x, y, s = 2.45, rot = 0 }) {
  return `<div class="device" style="left:${x}px;top:${y}px;--s:${s};transform:rotate(${rot}deg)">
  <div class="device__body"><div class="device__screen" data-fit-root>${STATUS_BAR}${SCREENS[screen](c)}</div></div>
</div>`
}

const copy = (c, key, { align = 'center', eyebrow = true, top = 150 } = {}) =>
  `<header class="copy copy--${align}" style="top:${top}px">
  ${eyebrow ? `<div class="copy__eyebrow">${c.t(`slides.${key}.eyebrow`)}</div>` : ''}
  <h1>${c.t(`slides.${key}.headline`)}</h1>
  <p>${c.t(`slides.${key}.sub`)}</p>
</header>`

/** One of the fleet's cars: its photo when the fleet file has one, else a drawing of its shape and paint. */
const car = (c, v) =>
  carArt({
    body: v.body,
    paint: v.paint,
    livery: c.fleet.livery ? c.pal.fill : null,
    image: c.asset(v.image),
    label: v.label,
  })
const seats = (c, n) => c.t('app.seats', { count: c.v.count(n) }, n)

export const SLIDES = [
  {
    id: '01-hero',
    ground: 'brand',
    html(c) {
      const tiles = pickVehicles(c.fleet.vehicles, 3)
      return `<div class="hero__brand">${logo(c.fleet, 132)}<span>${esc(c.fleet.name)}</span></div>
${copy(c, 'hero', { align: 'start', eyebrow: false, top: 360 })}
${tiles.map((v, i) => `<div class="hero__tile" style="top:${1180 + i * 500}px">${car(c, v)}<span>${esc(v.label)}</span></div>`).join('')}
${device(c, 'home', { x: 600, y: 1000, s: 2.05, rot: -6 })}`
    },
  },
  {
    id: '02-book',
    ground: 'dark',
    html(c) {
      const r = c.fleet.rides[0]
      return `${copy(c, 'book')}
${device(c, 'choose', { x: 260, y: 780, s: 2.3 })}
<div class="callout" data-fit-root style="left:40px;top:2140px;width:600px;transform:rotate(-4deg)">
  <div class="callout__car">${car(c, r.car)}</div>
  <div class="callout__row"><span class="callout__title">${esc(r.name)}</span><span class="callout__sub callout__seats">${icon('seat', 'tint')}${seats(c, r.seats)}</span></div>
</div>`
    },
  },
  {
    id: '03-drivers',
    ground: 'dark',
    html(c) {
      const people = c.fleet.drivers.slice(0, 2)
      return `${copy(c, 'drivers')}
<div class="drivers">${people
        .map(
          (d) => `<div class="dcard" data-fit-root>
  ${avatar(d, 220)}
  <div class="dcard__name">${esc(d.name)}</div>
  <div class="dcard__sub">${c.t('callout.local_driver', { city: esc(c.fleet.city) })}</div>
</div>`,
        )
        .join('')}</div>
${device(c, 'details', { x: 192, y: 1410, s: 2.2 })}`
    },
  },
  {
    id: '04-fleet',
    ground: 'deep',
    html(c) {
      const cars = pickVehicles(c.fleet.vehicles, 4)
      // Fewer cars get taller cards, so the slide stays full.
      const h = Math.min(640, Math.floor((2080 - 36 * (cars.length - 1)) / cars.length))
      return `${copy(c, 'fleet')}
<div class="lineup">${cars
        .map(
          (
            v,
            i,
          ) => `<div class="lineup__card${i % 2 ? ' lineup__card--flip' : ''}" style="height:${h}px" data-fit-root>
  <div class="lineup__car">${car(c, v)}</div>
  <div class="lineup__text">${v.generic ? '' : `<div class="lineup__make">${esc(v.make)}</div>`}<div class="lineup__name">${esc(v.generic ? v.label : v.model)}</div>${
    v.ride
      ? `${v.generic ? '' : `<div class="lineup__ride">${esc(v.ride.name)}</div>`}<div class="lineup__sub">${icon('seat')}${seats(c, v.ride.seats)}</div>`
      : ''
  }</div>
</div>`,
        )
        .join('')}</div>`
    },
  },
  {
    id: '05-later',
    ground: 'dark',
    html(c) {
      return `${copy(c, 'later')}
${device(c, 'later', { x: 120, y: 780, s: 2.3 })}
<div class="callout callout--pass" data-fit-root style="left:680px;top:1990px;width:600px;transform:rotate(4deg)">
  <div class="callout__head">${icon('plane', 'tint')}<span>${esc(c.fleet.story.dropoff)}</span></div>
  <div class="callout__day">${c.v.pickupDay}</div>
  <div class="callout__time">${c.v.pickupTime}</div>
  <span class="pill pill--big">${icon('check')}${c.t('callout.reserved')}</span>
</div>`
    },
  },
  {
    id: '06-activity',
    ground: 'dark',
    html(c) {
      const d = c.fleet.drivers[0]
      const r = c.fleet.rides[0]
      return `${copy(c, 'activity')}
${device(c, 'activity', { x: 340, y: 780, s: 2.3 })}
<div class="callout" data-fit-root style="left:40px;top:2080px;width:580px;transform:rotate(-4deg)">
  <div class="callout__head">${icon('calendar', 'tint')}<span>${c.t('app.upcoming')}</span></div>
  <div class="callout__who">${avatar(d, 72)}<div><div class="callout__title">${esc(d.name)}</div><div class="callout__sub">${esc(r.name)} · ${c.v.pickupDay}</div></div></div>
  <span class="pill pill--big">${icon('check')}${c.t('app.status_confirmed')}</span>
</div>`
    },
  },
  {
    id: '07-local',
    ground: 'brand',
    html(c) {
      const f = c.fleet
      const point = (name, text) =>
        `<div class="point"><span class="point__icon">${icon(name)}</span><span>${text}</span></div>`
      return `<div class="hero__brand">${logo(f, 132)}<span>${esc(f.name)}</span></div>
${copy(c, 'local', { align: 'start', eyebrow: false, top: 360 })}
<div class="points" data-fit-root>
  ${point('store', c.t('callout.local_business'))}
  ${point('person', c.t('callout.local_drivers'))}
  ${point('check', c.t('callout.book_direct'))}
</div>
<div class="duo">${f.drivers
        .slice(0, 2)
        .map((d) => `<div class="duo__one">${avatar(d, 200)}<span>${esc(d.name)}</span></div>`)
        .join('')}</div>
<div class="parade">${pickVehicles(f.vehicles, 3)
        .map(
          (v, i) => `<div class="parade__car" style="left:${-160 + i * 560}px">${car(c, v)}</div>`,
        )
        .join('')}</div>`
    },
  },
]

export const STATUS_BAR = `<div class="sb" aria-hidden="true">
  <span class="sb__time">9:41</span>
  <span class="sb__island"></span>
  <span class="sb__icons">
    <svg viewBox="0 0 20 14"><rect x="0" y="9" width="3.5" height="5" rx="1"/><rect x="5.5" y="6.5" width="3.5" height="7.5" rx="1"/><rect x="11" y="3.5" width="3.5" height="10.5" rx="1"/><rect x="16.5" y="0" width="3.5" height="14" rx="1"/></svg>
    <svg viewBox="0 0 18 14"><path d="M9 11.2a2 2 0 110 2.8 2 2 0 010-2.8zM4.9 8.4a5.8 5.8 0 018.2 0l-1.4 1.4a3.8 3.8 0 00-5.4 0zM1.4 4.9a10.7 10.7 0 0115.2 0l-1.4 1.4a8.7 8.7 0 00-12.4 0z"/></svg>
    <svg viewBox="0 0 28 14"><rect x="0.5" y="0.5" width="24" height="13" rx="4" fill="none" stroke="currentColor" opacity=".4"/><rect x="2.5" y="2.5" width="20" height="9" rx="2.2"/><path d="M26 4.5v5a2.5 2.5 0 000-5z" opacity=".4"/></svg>
  </span>
</div>`
