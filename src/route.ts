// Geometry and labels for the route preview. Pure, so tests can run it.

export type Point = { latitude: number; longitude: number }
/** A short straight piece of the drawn route, centred at x, y. */
export type Piece = { x: number; y: number; length: number; angle: number }
export type RouteShape = { stops: { x: number; y: number }[]; pieces: Piece[] }

/** Space to keep clear on each side. */
export type Edges = { top: number; right: number; bottom: number; left: number }

/** Smallest span drawn, in degrees of latitude (about 600 m), so a short hop isn't blown up. */
const MIN_SPAN = 0.0055

/**
 * Lays out a route of two or more points in a width × height box, leaving
 * `pad` clear on every side. Each leg is a gentle curve, like a road that isn't a
 * straight line, cut into short pieces a View can draw. It is a picture of
 * where the stops are, not the road the driver will take.
 */
export function routeShape(points: Point[], width: number, height: number, pad: number | Edges = 36): RouteShape {
  const edge = typeof pad === 'number' ? { top: pad, right: pad, bottom: pad, left: pad } : pad
  const roomX = width - edge.left - edge.right,
    roomY = height - edge.top - edge.bottom
  if (points.length < 2 || roomX <= 0 || roomY <= 0) return { stops: [], pieces: [] }
  const lat = points.reduce((sum, p) => sum + p.latitude, 0) / points.length
  const squash = Math.cos((lat * Math.PI) / 180)
  const flat = points.map((p) => ({ x: p.longitude * squash, y: -p.latitude }))
  const xs = flat.map((p) => p.x),
    ys = flat.map((p) => p.y)
  const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  const spanX = Math.max(maxX - minX, MIN_SPAN),
    spanY = Math.max(maxY - minY, MIN_SPAN)
  const scale = Math.min(roomX / spanX, roomY / spanY)
  const midX = (minX + maxX) / 2,
    midY = (minY + maxY) / 2
  const stops = flat.map((p) => ({ x: edge.left + roomX / 2 + (p.x - midX) * scale, y: edge.top + roomY / 2 + (p.y - midY) * scale }))

  const pieces: Piece[] = []
  for (let i = 1; i < stops.length; i++) {
    const a = stops[i - 1]!,
      b = stops[i]!
    const dx = b.x - a.x,
      dy = b.y - a.y
    const length = Math.hypot(dx, dy)
    if (length < 1) continue
    // Bow the leg sideways by a sixth of its length.
    const bend = length / 6
    const control = { x: (a.x + b.x) / 2 - (dy / length) * bend, y: (a.y + b.y) / 2 + (dx / length) * bend }
    const steps = Math.max(6, Math.min(28, Math.round(length / 10)))
    let prev = a
    for (let s = 1; s <= steps; s++) {
      const t = s / steps
      const next = {
        x: (1 - t) ** 2 * a.x + 2 * (1 - t) * t * control.x + t ** 2 * b.x,
        y: (1 - t) ** 2 * a.y + 2 * (1 - t) * t * control.y + t ** 2 * b.y,
      }
      pieces.push({
        x: (prev.x + next.x) / 2,
        y: (prev.y + next.y) / 2,
        length: Math.hypot(next.x - prev.x, next.y - prev.y),
        angle: Math.atan2(next.y - prev.y, next.x - prev.x),
      })
      prev = next
    }
  }
  return { stops, pieces }
}

/**
 * The same gentle curve as coordinates, to draw over a real map. It joins the
 * stops; it is not the road the driver will take.
 */
export function routeArc(points: Point[], steps = 32): Point[] {
  const line: Point[] = points.slice(0, 1)
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!,
      b = points[i]!
    // Longitude degrees shrink away from the equator, so bend in even units.
    const squash = Math.cos((((a.latitude + b.latitude) / 2) * Math.PI) / 180) || 1
    const dx = (b.longitude - a.longitude) * squash,
      dy = b.latitude - a.latitude
    const side = dx < 0 ? -1 : 1
    const control = {
      latitude: (a.latitude + b.latitude) / 2 + (dx * side) / 6,
      longitude: (a.longitude + b.longitude) / 2 - (dy * side) / 6 / squash,
    }
    for (let s = 1; s <= steps; s++) {
      const t = s / steps
      const at = (from: number, via: number, to: number) => (1 - t) ** 2 * from + 2 * (1 - t) * t * via + t ** 2 * to
      line.push({
        latitude: at(a.latitude, control.latitude, b.latitude),
        longitude: at(a.longitude, control.longitude, b.longitude),
      })
    }
  }
  return line
}

/** The part of the world a width × height map shows so the points fill it, keeping `edge` clear. */
export function routeRegion(points: Point[], width: number, height: number, edge: Edges) {
  const lat = points.map((p) => p.latitude),
    lng = points.map((p) => p.longitude)
  const [south, north, west, east] = [Math.min(...lat), Math.max(...lat), Math.min(...lng), Math.max(...lng)]
  const midLat = (south + north) / 2
  const squash = Math.cos((midLat * Math.PI) / 180) || 1
  const roomX = Math.max(1, width - edge.left - edge.right),
    roomY = Math.max(1, height - edge.top - edge.bottom)
  // Degrees of latitude in one point on screen, the same in both directions.
  const scale = Math.max(((east - west) * squash) / roomX, (north - south) / roomY, MIN_SPAN / Math.min(roomX, roomY))
  return {
    latitude: midLat + ((edge.top - edge.bottom) / 2) * scale,
    longitude: (west + east) / 2 + (((edge.right - edge.left) / 2) * scale) / squash,
    latitudeDelta: height * scale,
    longitudeDelta: (width * scale) / squash,
  }
}

/** Straight-line distance in km. */
export function straightKm(from: Point, to: Point) {
  const rad = (d: number) => (d * Math.PI) / 180
  const a =
    Math.sin(rad(to.latitude - from.latitude) / 2) ** 2 +
    Math.cos(rad(from.latitude)) * Math.cos(rad(to.latitude)) * Math.sin(rad(to.longitude - from.longitude) / 2) ** 2
  return 12742 * Math.asin(Math.sqrt(a))
}

const usesMiles = (locale: string) => /-(US|GB|LR|MM)\b/.test(locale)
const defaultLocale = () => Intl.NumberFormat().resolvedOptions().locale

/** "3.3 mi" or "5.3 km", from meters. */
export function length(meters: number, locale = defaultLocale()) {
  const miles = usesMiles(locale)
  const value = miles ? meters / 1609.344 : meters / 1000
  const shown = value < 0.1 ? '<0.1' : value < 10 ? value.toFixed(1) : Math.round(value)
  return shown + (miles ? ' mi' : ' km')
}

/** "18 min" or "1 hr 5 min". */
export function duration(seconds: number) {
  const minutes = Math.max(1, Math.round(seconds / 60))
  if (minutes < 60) return `${minutes} min`
  const rest = minutes % 60
  return `${Math.floor(minutes / 60)} hr` + (rest ? ` ${rest} min` : '')
}

/** Meter's trip time and road distance, as much of it as is known: "18 min · 3.3 mi". */
export function tripLabel(trip: { distance_meters?: number | null; duration_seconds?: number | null }, locale = defaultLocale()) {
  const parts = [
    trip.duration_seconds != null ? duration(trip.duration_seconds) : null,
    trip.distance_meters != null ? length(trip.distance_meters, locale) : null,
  ].filter(Boolean)
  return parts.length ? parts.join(' · ') : null
}
