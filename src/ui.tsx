import type React from 'react'
// The app's only building blocks. Rules: docs/design.md.
import { SymbolView, type SFSymbol, type AndroidSymbol } from 'expo-symbols'
import {
  createContext,
  Children,
  Fragment,
  isValidElement,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import {
  ActivityIndicator,
  Image,
  Keyboard,
  LayoutAnimation,
  Platform,
  Pressable,
  ScrollView,
  Switch,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
  type ColorValue,
  type TextInputProps,
  type ViewStyle,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { brandColors, colors } from './colors'
import { radius, space, type } from './theme'

/** accent: text, icons, borders. fill + onFill: the primary button and badges. */
type Theme = ReturnType<typeof brandColors> & { brand: string | null }
const ThemeContext = createContext<Theme>({ ...brandColors(null), brand: null })
export function ThemeProvider({ brand, children }: { brand: string | null; children: ReactNode }) {
  const value = useMemo(() => ({ ...brandColors(brand), brand }), [brand])
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}
export const useTheme = () => useContext(ThemeContext)

export type IconName = { ios: SFSymbol; android: AndroidSymbol }
export function Icon({
  name,
  size = 20,
  color = colors.label,
}: {
  name: IconName
  size?: number
  color?: ColorValue
}) {
  return (
    <SymbolView
      name={{ ios: name.ios, android: name.android }}
      size={size}
      tintColor={color}
      resizeMode="scaleAspectFit"
      style={{ width: size, height: size }}
    />
  )
}

const InFooter = createContext(false)

/**
 * How far the keyboard overlaps this view's bottom edge, measured in window
 * coordinates so headers, tab bars and sheets can't throw it off.
 */
type ViewHandle = React.ComponentRef<typeof View>
function useKeyboardOverlap(ref: React.RefObject<ViewHandle | null>) {
  const [overlap, setOverlap] = useState(0)
  useEffect(() => {
    const ios = Platform.OS === 'ios'
    const show = Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', (e) => {
      ref.current?.measureInWindow((_x: number, y: number, _w: number, height: number) => {
        if (ios) LayoutAnimation.configureNext(LayoutAnimation.create(e.duration || 250, 'keyboard', 'opacity'))
        setOverlap(Math.max(0, y + height - e.endCoordinates.screenY))
      })
    })
    const hide = Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', (e) => {
      if (ios) LayoutAnimation.configureNext(LayoutAnimation.create(e.duration || 250, 'keyboard', 'opacity'))
      setOverlap(0)
    })
    return () => {
      show.remove()
      hide.remove()
    }
  }, [ref])
  return overlap
}

/**
 * Every screen's root. It owns scrolling, the keyboard and the footer: the
 * footer (the screen's one primary action) always sits above the keyboard and
 * the content scrolls behind it. See docs/design.md and tests/design-rules.
 */
export function Screen({
  children,
  footer,
  header = false,
  hero,
}: {
  children: ReactNode
  footer?: ReactNode
  /** A map that fills the top of the screen, behind a transparent header. The content becomes a sheet over it. */
  hero?: ReactNode
  /** True under a native stack header; false on tab roots and full-screen pages. */
  header?: boolean
}) {
  const insets = useSafeAreaInsets()
  const root = useRef<ViewHandle>(null)
  const keyboard = useKeyboardOverlap(root)
  const { height } = useWindowDimensions()
  return (
    <View ref={root} style={[styles.screen, { paddingBottom: keyboard }]}>
      {hero && (
        // The keyboard needs the room more than the map does.
        <View style={{ height: keyboard ? insets.top + 78 : Math.max(240, height * 0.36) }}>{hero}</View>
      )}
      <ScrollView
        style={[{ flex: 1 }, hero ? styles.sheet : null]}
        contentInsetAdjustmentBehavior={header && !hero ? 'automatic' : 'never'}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        automaticallyAdjustKeyboardInsets={false}
        contentContainerStyle={{
          paddingHorizontal: space.screen,
          paddingTop: hero ? 16 : header ? 12 : insets.top + 12,
          paddingBottom: footer ? 24 : keyboard ? 24 : insets.bottom + 110,
          gap: hero ? 12 : space.section,
        }}
      >
        {children}
      </ScrollView>
      {footer && (
        <InFooter.Provider value>
        <View
          testID="screen-footer"
          style={[styles.footer, { paddingBottom: keyboard ? 12 : Math.max(insets.bottom, 16) }]}
        >
          {footer}
        </View>
        </InFooter.Provider>
      )}
    </View>
  )
}

export function LargeTitle({ children }: { children: ReactNode }) {
  return (
    <Text accessibilityRole="header" style={[type.largeTitle, styles.label, { marginHorizontal: 4 }]}>
      {children}
    </Text>
  )
}

export function Section({
  title,
  action,
  footer,
  children,
}: {
  title?: string
  action?: { label: string; onPress: () => void }
  footer?: string
  children: ReactNode
}) {
  const { accent } = useTheme()
  return (
    <View style={{ gap: 8 }}>
      {(title || action) && (
        <View style={styles.sectionHeader}>
          {title && (
            <Text accessibilityRole="header" style={[type.section, styles.label]}>
              {title}
            </Text>
          )}
          {action && (
            <Pressable hitSlop={12} onPress={action.onPress} accessibilityRole="button">
              <Text style={[type.subhead, { color: accent }]}>{action.label}</Text>
            </Pressable>
          )}
        </View>
      )}
      {children}
      {footer && <Text style={[type.footnote, styles.secondary, { marginHorizontal: 4 }]}>{footer}</Text>}
    </View>
  )
}

/** Grouped rows on one surface, separated by hairlines. */
export function Card({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  const items = Children.toArray(children).filter(isValidElement)
  return (
    <View style={[styles.card, style]}>
      {items.map((child, i) => (
        <Fragment key={child.key ?? i}>
          {i > 0 && <View style={styles.separator} />}
          {child}
        </Fragment>
      ))}
    </View>
  )
}

export function Row({
  icon,
  title,
  subtitle,
  trailing,
  onPress,
  accented,
  chevron = !!onPress,
  testID,
  lines = 2,
  match,
  caption,
}: {
  icon?: IconName
  title: string
  /** Typed text to show in bold where the title starts with it or contains it. */
  match?: string
  /** A short note under the icon, such as a distance. */
  caption?: string | null
  subtitle?: string | null
  /** Most lines the subtitle may take; terms with several parts need more. */
  lines?: number
  trailing?: ReactNode
  onPress?: () => void
  /** For the add or create row at the end of a list. */
  accented?: boolean
  chevron?: boolean
  testID?: string
}) {
  const { accent } = useTheme()
  const content = (
    <>
      {icon && (
        <View style={{ alignItems: 'center', gap: 3, minWidth: 44 }}>
          <View style={styles.iconCircle}>
            <Icon name={icon} size={18} color={accented ? accent : colors.label} />
          </View>
          {!!caption && <Text style={[type.footnote, styles.secondary, { fontSize: 12 }]}>{caption}</Text>}
        </View>
      )}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text numberOfLines={2} style={[type.body, { color: accented ? accent : colors.label }]}>
          {highlighted(title, match)}
        </Text>
        {!!subtitle && (
          <Text numberOfLines={lines} style={[type.subhead, styles.secondary]}>
            {subtitle}
          </Text>
        )}
      </View>
      {typeof trailing === 'string' ? (
        <Text style={[type.headline, styles.label]}>{trailing}</Text>
      ) : (
        trailing
      )}
      {chevron && <Icon name={{ ios: 'chevron.right', android: 'chevron_right' }} size={13} color={colors.tertiary} />}
    </>
  )
  if (!onPress) return <View style={styles.row}>{content}</View>
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      {content}
    </Pressable>
  )
}

function highlighted(title: string, match?: string) {
  const at = match?.trim() ? title.toLowerCase().indexOf(match.trim().toLowerCase()) : -1
  if (at < 0) return title
  const end = at + match!.trim().length
  return (
    <>
      {title.slice(0, at)}
      <Text style={{ fontWeight: '700' }}>{title.slice(at, end)}</Text>
      {title.slice(end)}
    </>
  )
}

/**
 * Where search is looking, drawn as a small map tile: a dot for the rider's
 * precise position, a dashed ring for an approximate area, nothing when unknown.
 * It draws no real streets, so the app needs no maps SDK or key.
 */
export function MapContext({
  mark,
  title,
  subtitle,
  action,
}: {
  mark: 'precise' | 'approximate' | 'none'
  title: string
  subtitle: string
  action?: ReactNode
}) {
  return (
    <View style={[styles.card, { padding: 8, gap: 4 }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={styles.tileMap} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <View style={[styles.road, { top: 22, left: 0, right: 0, height: 5 }]} />
          <View style={[styles.road, { top: 50, left: 0, right: 0, height: 5 }]} />
          <View style={[styles.road, { left: 18, top: 0, bottom: 0, width: 5 }]} />
          <View style={[styles.road, { left: 48, top: 0, bottom: 0, width: 5 }]} />
          {mark === 'precise' && (
            <View style={styles.halo}>
              <View style={styles.dot} />
            </View>
          )}
          {mark === 'approximate' && <View style={styles.ring} />}
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
          <Text numberOfLines={1} style={[type.subhead, styles.label, { fontWeight: '600' }]}>
            {title}
          </Text>
          <Text numberOfLines={2} style={[type.footnote, styles.secondary]}>
            {subtitle}
          </Text>
        </View>
      </View>
      {action && <View style={{ alignItems: 'flex-start', paddingLeft: 84 }}>{action}</View>}
    </View>
  )
}

/** A row with an on/off switch. The whole row is the control. */
export function Toggle({
  title,
  subtitle,
  value,
  onChange,
  disabled,
}: {
  title: string
  subtitle?: string | null
  value: boolean
  onChange: (value: boolean) => void
  disabled?: boolean
}) {
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={title}
      accessibilityHint={subtitle ?? undefined}
      accessibilityState={{ checked: value, disabled: !!disabled }}
      disabled={disabled}
      onPress={() => onChange(!value)}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={[type.body, styles.label]}>{title}</Text>
        {!!subtitle && <Text style={[type.subhead, styles.secondary]}>{subtitle}</Text>}
      </View>
      <Switch
        accessible={false}
        importantForAccessibility="no-hide-descendants"
        value={value}
        disabled={disabled}
        onValueChange={onChange}
      />
    </Pressable>
  )
}

/** A label above its value, for review and detail screens. */
export function Detail({ label, value }: { label: string; value: string }) {
  return (
    <View style={[styles.row, { flexDirection: 'column', alignItems: 'flex-start', gap: 2 }]}>
      <Text style={[type.footnote, styles.secondary]}>{label}</Text>
      <Text style={[type.body, styles.label]}>{value}</Text>
    </View>
  )
}

export function Tiles({ children }: { children: ReactNode }) {
  return <View style={styles.tiles}>{children}</View>
}
export function Tile({
  icon,
  label,
  onPress,
  accented,
}: {
  icon: IconName
  label: string
  onPress: () => void
  accented?: boolean
}) {
  const { accent } = useTheme()
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.tile, pressed && styles.pressed]}
    >
      <Icon name={icon} size={28} color={accented ? accent : colors.label} />
      <Text style={[type.headline, styles.label]}>{label}</Text>
    </Pressable>
  )
}

type ButtonProps = {
  label: string
  onPress: () => void
  /** primary: the screen's one main action. secondary: a real alternative.
   * tertiary: low-emphasis navigation. destructive: ends or removes something. */
  variant?: 'primary' | 'secondary' | 'tertiary' | 'destructive'
  busy?: boolean
  busyLabel?: string
  disabled?: boolean
  icon?: IconName
  testID?: string
}
export function Button({
  label,
  onPress,
  variant = 'primary',
  busy,
  busyLabel,
  disabled,
  icon,
  testID,
}: ButtonProps) {
  const theme = useTheme()
  const footer = useContext(InFooter)
  if (__DEV__ && variant === 'primary' && !footer)
    console.error('A primary Button must be the Screen footer so it stays above the keyboard: ' + label)
  const inactive = disabled || busy
  const fill =
    variant === 'primary' ? theme.fill : variant === 'secondary' ? colors.raised : 'transparent'
  const color =
    variant === 'primary'
      ? theme.onFill
      : variant === 'tertiary'
        ? theme.accent
        : variant === 'destructive'
          ? colors.destructive
          : colors.label
  const height = variant === 'primary' ? 54 : variant === 'secondary' ? 48 : 44
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!inactive, busy: !!busy }}
      disabled={inactive}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        { height, borderRadius: height / 2, backgroundColor: fill },
        inactive && !busy && { opacity: 0.4 },
        pressed && styles.pressed,
      ]}
    >
      {busy ? (
        <ActivityIndicator color={color} />
      ) : (
        icon && <Icon name={icon} size={18} color={color} />
      )}
      <Text
        numberOfLines={1}
        style={{ color, fontSize: variant === 'primary' ? 18 : 16, fontWeight: variant === 'primary' ? '700' : '600' }}
      >
        {busy && busyLabel ? busyLabel : label}
      </Text>
    </Pressable>
  )
}

export function Chip({
  label,
  icon,
  onPress,
  tone = 'neutral',
  accessibilityLabel,
}: {
  label: string
  icon?: IconName
  onPress?: () => void
  tone?: 'neutral' | 'accent' | 'link'
  accessibilityLabel?: string
}) {
  const { fill, onFill } = useTheme()
  const bg = tone === 'accent' ? fill : tone === 'link' ? colors.link : colors.raised
  const fg = tone === 'accent' ? onFill : tone === 'link' ? colors.onLink : colors.label
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : 'text'}
      accessibilityLabel={accessibilityLabel}
      disabled={!onPress}
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => [styles.chip, { backgroundColor: bg }, pressed && styles.pressed]}
    >
      {icon && <Icon name={icon} size={15} color={fg} />}
      <Text style={{ color: fg, fontSize: 15, fontWeight: '600' }}>{label}</Text>
    </Pressable>
  )
}

/** A Field's handle, e.g. to select its text. */
export type FieldHandle = React.ComponentRef<typeof TextInput>

export const Field = function Field(props: TextInputProps & { label: string; ref?: React.Ref<FieldHandle> }) {
  const { accent } = useTheme()
  const { label, style, ...rest } = props
  return (
    <TextInput
      accessibilityLabel={label}
      placeholderTextColor={colors.tertiary}
      selectionColor={accent}
      style={[styles.field, style]}
      {...rest}
    />
  )
}

export function Logo({ uri, size }: { uri: string | null; size: number }) {
  const { fill: accent, onFill: onAccent } = useTheme()
  if (uri)
    return (
      <Image
        accessibilityIgnoresInvertColors
        source={{ uri }}
        resizeMode="cover"
        style={{ width: size, height: size, borderRadius: size * 0.24, backgroundColor: colors.raised }}
      />
    )
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.24,
        backgroundColor: accent,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Icon name={{ ios: 'car.fill', android: 'local_taxi' }} size={size * 0.55} color={onAccent} />
    </View>
  )
}

export function Message({ children, tone = 'secondary' }: { children: ReactNode; tone?: 'secondary' | 'error' }) {
  return (
    <Text style={[type.subhead, { color: tone === 'error' ? colors.destructive : colors.secondary, marginHorizontal: 4 }]}>
      {children}
    </Text>
  )
}

export const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  label: { color: colors.label },
  secondary: { color: colors.secondary },
  footer: {
    paddingHorizontal: space.screen,
    paddingTop: 12,
    gap: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.separator,
    backgroundColor: colors.surface,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginHorizontal: 4,
  },
  card: { backgroundColor: colors.surface, borderRadius: radius.card, overflow: 'hidden' },
  separator: { height: StyleSheet.hairlineWidth, backgroundColor: colors.separator, marginLeft: 16 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    minHeight: 56,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  pressed: { opacity: 0.6 },
  iconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.raised,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: space.gap },
  tileMap: {
    width: 72,
    height: 72,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: colors.map,
    alignItems: 'center',
    justifyContent: 'center',
  },
  road: { position: 'absolute', backgroundColor: colors.road },
  sheet: { marginTop: -radius.card, borderTopLeftRadius: radius.card, borderTopRightRadius: radius.card, backgroundColor: colors.background },
  mapChip: {
    position: 'absolute',
    // Apple's logo and legal link keep the left corner.
    right: 16,
    bottom: radius.card + 12,
    height: 34,
    paddingHorizontal: 13,
    borderRadius: 17,
    justifyContent: 'center',
    backgroundColor: colors.mapChip,
  },
  halo: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(10,132,255,0.25)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: { width: 16, height: 16, borderRadius: 8, borderWidth: 3, borderColor: colors.onLink, backgroundColor: colors.link },
  ring: {
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: colors.link,
    backgroundColor: 'rgba(10,132,255,0.12)',
  },
  tile: {
    flexBasis: '47%',
    flexGrow: 1,
    gap: 10,
    padding: 14,
    minHeight: 96,
    borderRadius: radius.card,
    backgroundColor: colors.surface,
    justifyContent: 'space-between',
  },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 20,
    alignSelf: 'stretch',
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 36,
    paddingHorizontal: 12,
    borderRadius: 18,
  },
  field: {
    color: colors.label,
    fontSize: 17,
    minHeight: 48,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
})
