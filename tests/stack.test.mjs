import test from 'node:test'
import assert from 'node:assert/strict'
import { opened, replaces } from '../src/stack.ts'

const stack = (...names) => ({ key: 's', index: names.length - 1, routes: names.map((name, i) => ({ name, key: name + i })) })
const names = (s) => s.routes.map((r) => r.name)

test('an ordered ride opens with nothing of the order left under it', () => {
  for (const from of [
    ['(tabs)', 'plan', 'order'],
    ['(tabs)', 'order'],
    ['(tabs)', 'details', 'order'],
    ['(tabs)', 'details', 'order', 'plan'],
  ]) {
    const next = opened(stack(...from), 'details', replaces.ordered)
    assert.deepEqual(names(next), ['(tabs)', 'details'])
    assert.equal(next.index, 1)
    assert.equal(next.routes[0].key, '(tabs)0', 'the tab the rider came from stays as it was')
  }
})

test('a new trip replaces an unfinished one, and keeps the ride it was rebooked from', () => {
  assert.deepEqual(names(opened(stack('(tabs)', 'plan', 'order'), 'plan', replaces.trip)), ['(tabs)', 'plan'])
  assert.deepEqual(names(opened(stack('(tabs)', 'details'), 'order', replaces.trip)), ['(tabs)', 'details', 'order'])
})

test('a ride opened from a notification replaces another ride, not an order in progress', () => {
  const next = opened(stack('(tabs)', 'details'), 'details', replaces.ride)
  assert.deepEqual(names(next), ['(tabs)', 'details'])
  assert.equal(next.routes[1].key, undefined, 'a new screen, so nothing of the last ride stays on it')
  assert.deepEqual(names(opened(stack('(tabs)', 'plan', 'order'), 'details', replaces.ride)), ['(tabs)', 'plan', 'order', 'details'])
})

test('screens that were only preloaded are not opened', () => {
  assert.deepEqual(names(opened({ ...stack('(tabs)', 'wallet'), index: 0 }, 'plan', replaces.trip)), ['(tabs)', 'plan'])
})
