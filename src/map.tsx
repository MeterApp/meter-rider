// The route on a map. Part of the kit; rules in docs/design.md.
import { useEffect, useRef, useState } from 'react'
import { Platform, StyleSheet, Text, useColorScheme, View } from 'react-native'
import MapView, { Marker, Polyline } from 'react-native-maps'
import { config } from './auth'
import { colors } from './colors'
import { routeArc, routeRegion, routeShape, type Edges, type Point } from './route'
import { accent, radius, type } from './theme'
import { styles, useTheme } from './ui'

/** Apple Maps needs no key. A connected fleet turns it on in rider.json; Android always draws its own. */
const apple = Platform.OS === 'ios' && (!config || config.maps === 'apple')

/**
 * Where the ride goes: pickup circle, small dots for stops, drop-off square,
 * joined by a curve in the brand tint. The curve joins the places; it isn't
 * the road the driver takes. `caption` says how far it is. Without points it
 * shows an empty map, so the screen keeps its shape. It fills its parent.
 */
export function RouteMap({
  points,
  caption,
  label,
  under = radius.card,
}: {
  points: Point[] | null
  caption: string | null
  label: string
  /** How much of the bottom a sheet covers. */
  under?: number
}) {
  const [height, setHeight] = useState(SHORT)
  return (
    <View
      onLayout={(e) => setHeight(e.nativeEvent.layout.height)}
      accessible
      accessibilityRole="image"
      accessibilityLabel={caption ? `${label}. ${caption}` : label}
      style={own.frame}
    >
      {apple && points ? (
        <AppleMap points={points} edges={clear(under)} />
      ) : (
        <DrawnMap points={points} edges={clear(under)} />
      )}
      {caption && height >= SHORT && (
        <View style={styles.mapChip}>
          <Text style={[type.subhead, styles.label, { fontWeight: '600' }]}>{caption}</Text>
        </View>
      )}
    </View>
  )
}

/** Under this height the keyboard is up: a strip of map, too short for the route or its caption. */
const SHORT = 180

// Clear of the back button above, and of the caption and the sheet's edge below.
const clear = (under: number) => ({ top: 72, right: 56, bottom: under + 40, left: 56 })

function AppleMap({ points, edges }: { points: Point[]; edges: Edges }) {
  const { brand } = useTheme()
  // The map takes a plain color, so it reads the appearance itself.
  const tint = accent(brand, useColorScheme() === 'light' ? 'light' : 'dark')
  const map = useRef<MapView>(null)
  const [size, setSize] = useState<{ width: number; height: number }>()
  const line = routeArc(points)
  const key = JSON.stringify(points)
  const region = size && routeRegion(line, size.width, size.height, edges)
  const shown = useRef(false)
  // A changed route, or a map the keyboard made smaller, moves the view to fit again.
  useEffect(() => {
    if (!region) return
    if (shown.current) map.current?.animateToRegion(region, 350)
    shown.current = true
  }, [key, size?.width, size?.height])
  return (
    <View
      style={StyleSheet.absoluteFill}
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout
        // Hold the view while the keyboard is up, so it is where it was afterwards.
        if (height >= SHORT || !size) setSize({ width, height })
      }}
    >
      {region && (
        <MapView
          ref={map}
          style={StyleSheet.absoluteFill}
          initialRegion={region}
          // Apple's logo and legal link have to stay in view, above the sheet.
          appleLogoInsets={{ top: 0, right: 0, left: 14, bottom: edges.bottom - 30 }}
          legalLabelInsets={{ top: 0, right: 0, left: 72, bottom: edges.bottom - 30 }}
          showsPointsOfInterests={false}
          rotateEnabled={false}
          pitchEnabled={false}
          toolbarEnabled={false}
        >
          <Polyline
            key={key + tint}
            coordinates={line}
            strokeColor={tint}
            strokeWidth={5}
            lineCap="round"
            lineJoin="round"
          />
          {points.map((p, i) => (
            <Marker key={i + key} coordinate={p} anchor={{ x: 0.5, y: 0.5 }} tappable={false}>
              <Mark index={i} last={points.length - 1} />
            </Marker>
          ))}
        </MapView>
      )}
    </View>
  )
}

function DrawnMap({ points, edges }: { points: Point[] | null; edges: Edges }) {
  const { accent: tint } = useTheme()
  const [size, setSize] = useState<{ width: number; height: number }>()
  const shape = size && points ? routeShape(points, size.width, size.height, edges) : null
  return (
    <View
      style={[StyleSheet.absoluteFill, { backgroundColor: colors.map }]}
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout
        // Hold the view while the keyboard is up, so it is where it was afterwards.
        if (height >= SHORT || !size) setSize({ width, height })
      }}
    >
      {['16%', '44%', '71%', '92%'].map((top) => (
        <View
          key={top}
          style={[styles.road, { top: top as `${number}%`, left: 0, right: 0, height: 6 }]}
        />
      ))}
      {['11%', '37%', '64%', '86%'].map((left) => (
        <View
          key={left}
          style={[styles.road, { left: left as `${number}%`, top: 0, bottom: 0, width: 6 }]}
        />
      ))}
      {shape?.pieces.map((p, i) => (
        <View
          key={i}
          style={{
            position: 'absolute',
            // Square pieces that overlap a little join without notches; the marks cover the ends.
            left: p.x - (p.length + 3) / 2,
            top: p.y - 2.5,
            width: p.length + 3,
            height: 5,
            backgroundColor: tint,
            transform: [{ rotate: `${p.angle}rad` }],
          }}
        />
      ))}
      {shape?.stops.map((p, i) => (
        <View key={i} style={{ position: 'absolute', left: p.x - 9, top: p.y - 9 }}>
          <Mark index={i} last={shape.stops.length - 1} />
        </View>
      ))}
    </View>
  )
}

function Mark({ index, last }: { index: number; last: number }) {
  const kind = index === 0 ? own.pickup : index === last ? own.dropoff : own.stop
  return (
    <View style={own.box}>
      <View style={[own.mark, kind]}>
        {(index === 0 || index === last) && (
          <View style={[own.core, index === 0 && { borderRadius: 4 }]} />
        )}
      </View>
    </View>
  )
}

const own = StyleSheet.create({
  frame: { flex: 1, overflow: 'hidden', backgroundColor: colors.map },
  box: { width: 18, height: 18, alignItems: 'center', justifyContent: 'center' },
  mark: { backgroundColor: colors.label, alignItems: 'center', justifyContent: 'center' },
  pickup: { width: 18, height: 18, borderRadius: 9 },
  dropoff: { width: 18, height: 18, borderRadius: 3 },
  stop: {
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 3,
    borderColor: colors.label,
    backgroundColor: colors.background,
  },
  core: { width: 8, height: 8, backgroundColor: colors.background },
})
