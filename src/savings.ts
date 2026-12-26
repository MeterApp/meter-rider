// How offers, vouchers and wallet activity read to a rider.
import { money, type Offer, type ReferralTerms, type Voucher, type Wallet } from './contracts.ts'

const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
export function date(iso: string) {
  return new Date(iso).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })
}

/** "2 left · up to $9.00 off · use by Jan 1, 2027" */
export function offerTerms(offer: Offer) {
  const d = offer.discount
  return [
    offer.uses_left !== null && offer.uses_left + ' left',
    d.type === 'percentage' && d.max_minor !== null && 'up to ' + money(d.max_minor, d.currency) + ' off',
    offer.min_fare_minor !== null && 'rides ' + money(offer.min_fare_minor, d.currency) + '+',
    offer.new_riders_only && 'first ride only',
    offer.expires_at && 'use by ' + date(offer.expires_at),
  ]
    .filter(Boolean)
    .join(' · ')
}

/** What an invite gives each side: "$10.00", or "50%". */
export function referralValue(terms: ReferralTerms) {
  return terms.amount_off_minor ? money(terms.amount_off_minor, terms.currency) : terms.discount_percentage + '%'
}
/** "$10.00 off a ride", "50% off 2 rides" */
export function referralReward(terms: ReferralTerms) {
  return referralValue(terms) + ' off ' + (terms.rides === 1 ? 'a ride' : terms.rides + ' rides')
}
/** The most a percentage takes off; an amount already says it. */
export function referralCap(terms: ReferralTerms) {
  return terms.amount_off_minor ? null : 'Up to ' + money(terms.max_discount_minor, terms.currency) + ' off each ride'
}

/** "3 rides left · up to $40.00 a ride" and where and when it pays. */
export function voucherTerms(voucher: Voucher) {
  const { areas, schedule } = voucher.rules
  const places = areas.map((a) => a.label).filter(Boolean)
  const windows = schedule?.windows.map((w) => {
    const sorted = [...w.days].sort()
    const run = sorted.length > 2 && sorted.every((d, i) => !i || d === sorted[i - 1]! + 1)
    const label = run
      ? days[sorted[0]!] + '–' + days[sorted.at(-1)!]
      : sorted.map((d) => days[d]).join(', ')
    return label + ' ' + w.start + '–' + w.end
  })
  return [
    voucher.rides_left + (voucher.rides_left === 1 ? ' ride left' : ' rides left') +
      ' · up to ' + money(voucher.max_per_ride_minor, voucher.currency) + ' a ride',
    [places.length ? places.join(', ') : 'Any trip', ...(windows ?? [])].join(' · '),
    voucher.expires_at ? 'Valid until ' + date(voucher.expires_at) : null,
  ]
    .filter(Boolean)
    .join('\n')
}

const reasons: Record<string, string> = {
  manual: 'From ',
  support: 'Support credit from ',
  refund: 'Refund from ',
  promo: 'Promo credit from ',
  referral: 'Referral reward from ',
  voucher_code: 'Voucher',
}
/** One activity entry as a row: title, detail and signed amount. */
export function activityRow(entry: Wallet['activity'][number], fleet: string) {
  const voucher = entry.credit_kind === 'voucher'
  const title =
    entry.type === 'spent'
      ? voucher ? 'Voucher ride' : 'Paid for a ride'
      : entry.type === 'returned'
        ? 'Returned after a cancellation'
        : entry.type === 'refunded'
          ? 'Ride refunded as credit'
          : entry.type === 'expired'
            ? 'Credit expired'
            : voucher
              ? 'Voucher added'
              : (reasons[entry.reason] ?? 'Credit from ') + (entry.reason === 'voucher_code' ? '' : fleet)
  const amount =
    entry.amount_minor !== null
      ? (entry.amount_minor > 0 ? '+' : '−') + money(Math.abs(entry.amount_minor), entry.currency)
      : entry.rides !== null
        ? (entry.rides > 0 ? '+' : '−') + Math.abs(entry.rides) + (Math.abs(entry.rides) === 1 ? ' ride' : ' rides')
        : ''
  return { title, subtitle: date(entry.at), amount }
}
