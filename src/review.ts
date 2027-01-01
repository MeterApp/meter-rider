/** An order response opens Details. Wait for its first status read before asking. */
export function canReviewBooking(justOrdered: boolean | undefined, state: string, paymentRequired: boolean | undefined) {
  return justOrdered === true && paymentRequired === false &&
    ['pending', 'dispatching', 'assigned', 'confirmed', 'arriving'].includes(state)
}

// A request is the only thing we can observe. Stores can silently suppress
// their dialog, so never retry just because the rider didn't leave a rating.
export function reviewOnce(store: {
  requested: () => Promise<boolean>
  available: () => Promise<boolean>
  remember: () => Promise<void>
  request: () => Promise<void>
}) {
  let pending = false
  return async (visible: () => boolean) => {
    if (pending || !visible()) return
    pending = true
    try {
      if ((await store.requested()) || !(await store.available()) || !visible()) return
      await store.remember()
      if (visible()) await store.request()
    } finally {
      pending = false
    }
  }
}

export function scheduleReview(request: (visible: () => boolean) => void) {
  let visible = true
  const timer = setTimeout(() => request(() => visible), 3000)
  return () => {
    visible = false
    clearTimeout(timer)
  }
}
