// Errors only, for the publisher's own Sentry project. Crashes and unhandled
// errors keep their type, stack and device model; every field that can hold
// rider input (messages, breadcrumbs, request data, user, extra context) is
// dropped before sending. No tracing, replay or session tracking.
const kept = new Set(['os', 'device', 'app', 'runtime'])
export function scrub<E extends Record<string, any>>(event: E, platform: string): E | null {
  const exception = event.exception?.values?.map((value: Record<string, any>) => ({
    type: value.type,
    mechanism: value.mechanism ? { type: value.mechanism.type, handled: value.mechanism.handled } : undefined,
    stacktrace: value.stacktrace,
  }))
  const operation = event.tags?.operation
  if (!exception?.length && !operation) return null
  return {
    event_id: event.event_id,
    timestamp: event.timestamp,
    platform: event.platform,
    level: event.level ?? 'error',
    release: event.release,
    dist: event.dist,
    environment: event.environment,
    message: operation ? 'Rider operation failed' : undefined,
    exception: exception?.length ? { values: exception } : undefined,
    tags: {
      ...(operation ? { operation } : {}),
      fleet_id: event.tags?.fleet_id,
      platform,
    },
    contexts: Object.fromEntries(Object.entries(event.contexts ?? {}).filter(([k]) => kept.has(k))),
  } as unknown as E
}
