// The App Store slides, in gallery order. Each lays out a 1320 × 2868 stage; the ground fills the canvas.
// `ground` is 'brand' (the exact fleet color) or 'dark' (black lit by the fleet color).
import { avatar, carArt, esc, icon, logo } from './art.mjs'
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

const car = (c, ride) =>
  carArt({
    body: ride.body,
    paint: ride.paint,
    livery: ride.livery ? c.pal.fill : null,
    image: c.asset(ride.image),
    label: ride.name,
  })

export const SLIDES = [
  {
    id: '01-hero',
    ground: 'brand',
    html(c) {
      const tiles = c.fleet.rides.slice(0, 3)
      return `<div class="hero__brand">${logo(c.fleet, 132)}<span>${esc(c.fleet.name)}</span></div>
${copy(c, 'hero', { align: 'start', eyebrow: false, top: 360 })}
${tiles.map((r, i) => `<div class="hero__tile" style="top:${1180 + i * 500}px">${car(c, r)}<span>${esc(r.name)}</span></div>`).join('')}
${device(c, 'home', { x: 600, y: 1000, s: 2.05, rot: -6 })}`
    },
  },
  {
    id: '02-prices',
    ground: 'dark',
    html(c) {
      const r = c.fleet.rides[0]
      return `${copy(c, 'prices')}
${device(c, 'choose', { x: 260, y: 780, s: 2.3 })}
<div class="callout" data-fit-root style="left:40px;top:2020px;width:600px;transform:rotate(-4deg)">
  <div class="callout__car">${car(c, r)}</div>
  <div class="callout__row"><span class="callout__title">${esc(r.name)}</span><span class="callout__big">${c.v.money(r.price)}</span></div>
  <div class="callout__row"><span class="callout__sub">${c.t('app.seats', { count: c.v.count(r.seats) })}</span><span class="tint callout__sub">${c.t('app.fixed')}</span></div>
</div>`
    },
  },
  {
    id: '03-drivers',
    ground: 'dark',
    html(c) {
      const people = c.fleet.drivers.slice(0, 3)
      return `${copy(c, 'drivers')}
<div class="drivers">${people
        .map(
          (d, i) => `<div class="dcard" data-fit-root>
  ${i === 0 ? `<span class="dcard__badge">${c.t('callout.top_rated')}</span>` : ''}
  ${avatar(d, 168)}
  <div class="dcard__name">${esc(d.name)}</div>
  <div class="dcard__rating"><span class="tint">${icon('star')}</span>${c.v.rating(d.rating)}</div>
  <div class="dcard__sub">${c.t('callout.rides', { count: c.v.count(d.rides) })}</div>
  <div class="dcard__sub">${c.t('callout.driving_since', { year: c.v.year(d.since) })}</div>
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
      return `${copy(c, 'fleet')}
<div class="lineup">${c.fleet.rides
        .slice(0, 4)
        .map(
          (r, i) => `<div class="lineup__card${i % 2 ? ' lineup__card--flip' : ''}" data-fit-root>
  <div class="lineup__car">${car(c, r)}</div>
  <div class="lineup__text"><div class="lineup__name">${esc(r.name)}</div><div class="lineup__sub">${icon('seat')}${c.t('app.seats', { count: c.v.count(r.seats) })}</div></div>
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
  <div class="callout__head">${icon('receipt', 'tint')}<span>${c.t('callout.receipt')}</span></div>
  <div class="callout__who">${avatar(d, 72)}<div><div class="callout__title">${esc(d.name)}</div><div class="callout__sub">${esc(r.name)} · ${c.v.pickupDay}</div></div></div>
  <div class="callout__row callout__total"><span class="callout__sub">${c.t('callout.total')}</span><span class="callout__big">${c.v.money(r.price)}</span></div>
</div>`
    },
  },
  {
    id: '07-local',
    ground: 'brand',
    html(c) {
      const f = c.fleet
      const stat = (value, label) =>
        `<div class="stat"><div class="stat__value">${value}</div><div class="stat__label">${label}</div></div>`
      return `<div class="hero__brand">${logo(f, 132)}<span>${esc(f.name)}</span></div>
${copy(c, 'local', { align: 'start', eyebrow: false, top: 360 })}
<div class="stats" data-fit-root>
  ${stat(c.v.count(c.v.years), c.t('callout.years', { city: esc(f.city) }))}
  ${stat(c.v.count(f.cars_on_road), c.t('callout.cars'))}
  ${stat(`${c.v.rating1(f.rating)}${icon('star')}`, c.t('callout.rating'))}
</div>
<div class="crew" data-fit-root>
  <div class="crew__faces">${f.drivers
    .slice(0, 5)
    .map((d) => avatar(d, 150))
    .join('')}</div>
  <div class="crew__label">${c.t('callout.drivers', { count: c.v.count(f.driver_count) })}</div>
</div>
${f.phone ? `<div class="dispatch" data-fit-root>${icon('phone')}<span>${c.t('app.call_dispatch')}</span><bdi>${esc(f.phone)}</bdi></div>` : ''}
<div class="parade">${f.rides
        .slice(0, 3)
        .map(
          (r, i) => `<div class="parade__car" style="left:${-160 + i * 560}px">${car(c, r)}</div>`,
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
