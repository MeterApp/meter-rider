import { router, useNavigationContainerRef } from 'expo-router'
import { useCallback } from 'react'
import { opened, replaces } from './stack'

type State = { key: string; index: number; routeNames: string[]; routes: { name: string; state?: unknown }[] }

/** The app's one stack: the navigator that has the order screen. */
function find(state: State | undefined): State | undefined {
  if (!state?.routeNames || state.routeNames.includes('order')) return state?.routeNames ? state : undefined
  for (const route of state.routes) {
    const found = find(route.state as State | undefined)
    if (found) return found
  }
}

/** Opens a screen in one step while replacing the ones it makes out of date (src/stack.ts). */
export function useOpen() {
  const root = useNavigationContainerRef()
  return useCallback(
    (name: 'plan' | 'order' | 'details', why: keyof typeof replaces) => {
      const stack = find(root.getRootState() as State | undefined)
      // Before the first screen is up there is nothing to replace, and the router waits for it.
      if (!stack) return router.navigate(`/${name}`)
      root.dispatch({ type: 'RESET', target: stack.key, payload: opened(stack, name, replaces[why]) })
    },
    [root],
  )
}
