// What is under each screen, so Back always leads somewhere that makes sense.
// Pure, so tests can run it. src/nav.ts applies it.

type Stack = { index: number; routes: { name: string }[] }
/** Screens that show the trip being booked. Only one trip is booked at a time. */
const booking = ['plan', 'order']

/** Every opening here replaces the screens whose content it changes, and keeps the rest under it. */
export const replaces = {
  /** A new trip: an unfinished one would show the new trip's places. */
  trip: booking,
  /** A ride just ordered: Back must not reach the order button, nor the ride it was rebooked from. */
  ordered: [...booking, 'details'],
  /** Another ride, from a notification: an order in progress stays under it. */
  ride: ['details'],
}

export function opened<S extends Stack>(stack: S, name: string, gone: string[]) {
  const routes = stack.routes.slice(0, stack.index + 1).filter((r) => !gone.includes(r.name))
  return { ...stack, index: routes.length, routes: [...routes, { name }] }
}
