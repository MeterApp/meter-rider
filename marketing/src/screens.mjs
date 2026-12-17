// Phone screens, 390 × 844 pt, drawn from the app's dark design (docs/design.md): black ground, grouped
// cards, the fleet color as the one tint. Inside the phone, show only what the app shows.
import { avatar, esc, icon, logo } from './art.mjs'

const row = ({ lead = '', title, sub = '', trail = '', cls = '' }) =>
  `<div class="row ${cls}">${lead}<div class="row__text"><div class="row__title">${title}</div>${sub ? `<div class="row__sub">${sub}</div>` : ''}</div>${trail}</div>`
const lead = (name, cls = '') => `<span class="row__icon ${cls}">${icon(name)}</span>`
const chev = `<span class="row__chev">${icon('chevron')}</span>`
const nav = (title) =>
  `<div class="nav"><span class="nav__back">${icon('back')}</span><span class="nav__title">${title}</span></div>`
const button = (label) => `<div class="foot"><div class="btn">${label}</div></div>`

function tabs(t, active) {
  const items = [
    ['house', t('app.tab_home')],
    ['grid', t('app.tab_services')],
    ['clock', t('app.tab_activity')],
    ['person', t('app.tab_account')],
  ]
  return `<div class="tabbar">${items
    .map(
      ([name, label], i) =>
        `<div class="tab${i === active ? ' tab--on' : ''}">${icon(name)}<span>${label}</span></div>`,
    )
    .join('')}</div>`
}

function route(c) {
  const s = c.fleet.story
  return `<div class="card route">
  ${row({ lead: '<span class="dot dot--from"></span>', title: esc(s.pickup), sub: c.t('app.pickup') })}
  ${row({ lead: '<span class="dot dot--to"></span>', title: esc(s.dropoff), sub: c.t('app.destination') })}
</div>`
}

export const SCREENS = {
  home(c) {
    const { t, fleet } = c
    const s = fleet.story
    const tile = (name, label, on) =>
      `<div class="tile${on ? ' tile--on' : ''}">${icon(name)}<span>${label}</span></div>`
    return `<div class="ph">
  <div class="brandrow">${logo(fleet, 38)}<h1 class="title">${esc(fleet.name)}</h1></div>
  <div class="search">${icon('search')}<span class="search__label">${t('app.where_to')}</span><span class="chip">${icon('calendar')}${t('app.later')}</span></div>
  <h2 class="sec">${t('app.saved_places')}</h2>
  <div class="card">
    ${row({ lead: lead('pin'), title: t('app.home'), sub: esc(s.home), trail: chev })}
    ${row({ lead: lead('pin'), title: t('app.work'), sub: esc(s.work), trail: chev })}
    ${row({ lead: lead('pencil', 'tint'), title: `<span class="tint">${t('app.edit_places')}</span>` })}
  </div>
  <h2 class="sec">${t('app.services')}<span class="sec__action">${t('app.see_all')}</span></h2>
  <div class="tiles">
    ${tile('car', t('app.get_ride'))}${tile('calendar', t('app.reserve'))}${tile('doc', t('app.get_quote'))}${tile('phone', t('app.call_dispatch'), true)}
  </div>
  ${tabs(t, 0)}
</div>`
  },

  choose(c) {
    const { t, v, fleet } = c
    const rides = fleet.rides.slice(0, 3)
    return `<div class="ph">
  ${nav(t('app.choose_ride'))}
  <h2 class="sec">${t('app.your_route')}</h2>
  ${route(c)}
  <h2 class="sec">${t('app.choose_ride')}</h2>
  <div class="card">
    ${rides
      .map((r, i) =>
        row({
          cls: i === 0 ? 'row--on' : '',
          lead:
            i === 0
              ? `<span class="row__icon tint">${icon('check')}</span>`
              : '<span class="row__icon row__icon--empty"></span>',
          title: esc(r.name),
          sub: `${t('app.seats', { count: v.count(r.seats) })} · ${t('app.fixed')}`,
          trail: `<span class="row__value">${v.money(r.price)}</span>`,
        }),
      )
      .join('')}
  </div>
  ${button(t('app.choose_option', { ride: esc(rides[0].name) }))}
</div>`
  },

  later(c) {
    const { t, v } = c
    return `<div class="ph">
  ${nav(t('app.plan'))}
  ${route(c)}
  <div class="chips"><span class="chip chip--link">${icon('location')}${t('app.current_location')}</span><span class="chip chip--on">${icon('calendar')}${t('app.later')}</span></div>
  <div class="card">
    ${row({ title: v.pickupDay, sub: t('app.pickup_date'), trail: chev })}
    ${row({ title: v.pickupTime, sub: t('app.pickup_time'), trail: chev })}
    ${row({ title: v.count(2), sub: t('app.passengers'), trail: chev })}
  </div>
  ${button(t('app.see_prices'))}
</div>`
  },

  details(c) {
    const { t, v, fleet } = c
    const d = fleet.drivers[0]
    const r = fleet.rides[d.ride ?? 0]
    return `<div class="ph">
  ${nav(esc(r.name))}
  <div class="status"><span class="pill">${t('app.status_assigned')}</span><span class="status__when">${v.pickupDay} · ${v.pickupTime}</span></div>
  <h2 class="sec">${t('app.your_driver')}</h2>
  <div class="card driver">
    ${avatar(d, 64)}
    <div class="driver__text">
      <div class="driver__name">${esc(d.name)}</div>
      <div class="driver__meta"><span class="tint">${icon('star')}</span>${v.rating(d.rating)} · ${t('callout.rides', { count: v.count(d.rides) })}</div>
      <div class="driver__car">${esc(d.car)} · <span class="plate">${esc(d.plate)}</span></div>
    </div>
  </div>
  <h2 class="sec">${t('app.your_route')}</h2>
  ${route(c)}
  <div class="card">${row({ lead: lead('phone', 'tint'), title: `<span class="tint">${t('app.call_dispatch')}</span>` })}</div>
  ${button(t('app.track'))}
</div>`
  },

  activity(c) {
    const { t, v, fleet } = c
    const s = fleet.story
    return `<div class="ph">
  <h1 class="large">${t('app.tab_activity')}</h1>
  <h2 class="sec">${t('app.upcoming')}</h2>
  <div class="card">
    ${row({ lead: lead('calendar', 'tint'), title: esc(s.dropoff), sub: `${v.pickupDay} · ${v.pickupTime}`, trail: `<span class="pill">${t('app.status_confirmed')}</span>` })}
  </div>
  <h2 class="sec">${t('app.past')}</h2>
  <div class="card">
    ${s.past
      .map((p, i) =>
        row({
          lead: lead('car'),
          title: esc(p.to),
          sub: `${v.pastDay(i)} · ${t('app.completed')}`,
          trail: `<span class="row__value">${v.money(p.price)}</span>`,
        }),
      )
      .join('')}
  </div>
  ${tabs(t, 2)}
</div>`
  },
}
