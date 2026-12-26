import assert from 'node:assert/strict'
import test from 'node:test'
import * as contracts from '../src/contracts.ts'
import { referralCap, referralReward, referralValue } from '../src/savings.ts'

const percent = { discount_percentage: 50, max_discount_minor: 1000, currency: 'USD', rides: 2, expiry_days: 30 }

test('a reward in money reads as money, not as 100%', () => {
  const amount = { ...percent, discount_percentage: 100, amount_off_minor: 1000, rides: 1 }
  assert.equal(referralValue(amount), contracts.money(1000, 'USD'))
  assert.equal(referralReward(amount), contracts.money(1000, 'USD') + ' off a ride')
  assert.equal(referralCap(amount), null)
})

test('a percentage keeps its cap, with or without the new field', () => {
  for (const terms of [percent, { ...percent, amount_off_minor: null }]) {
    assert.equal(referralReward(terms), '50% off 2 rides')
    assert.match(referralCap(terms), /^Up to .*10.* off each ride$/)
  }
})
