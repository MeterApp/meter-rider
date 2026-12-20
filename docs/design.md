# Design rules

The app follows stock iOS in light and dark mode, whichever the rider's system uses. Grouped backgrounds, cards and a single tint carry the fleet's brand. Build every screen from the kit in [src/ui.tsx](../src/ui.tsx), the colors in [src/colors.ts](../src/colors.ts) and the type and spacing in [src/theme.ts](../src/theme.ts). `npm test` runs [tests/design-rules.test.mjs](../tests/design-rules.test.mjs), which fails when a screen breaks the structural rules below.

## Screens

- Every screen renders `<Screen>`. It owns scrolling, the safe area and the keyboard. Screens never import `ScrollView`, `FlatList`, `KeyboardAvoidingView` or `TextInput` from React Native. Use `Field` for text input. *(tested)*
- When the keyboard opens, `Screen` shrinks to the space above it. The footer sits on top of the keyboard and the content scrolls behind it. Taps on suggestions and buttons work while the keyboard is up.
- Use `header` when the screen sits under a native stack header. Tab roots and full-screen pages leave it off and get a `LargeTitle`.

## Buttons and calls to action

| Variant | Use for | Look |
| --- | --- | --- |
| primary | The one action that moves the rider forward | 54 pt capsule in the fleet's fill color |
| secondary | A real alternative to the primary action | 48 pt raised gray capsule |
| tertiary | Navigation or a low-stakes extra ("Change ride", "Refresh") | 44 pt accent-colored text |
| destructive | Sign out, cancel a ride | Red text. Never filled |

- **Each screen has at most one primary button, and it goes in `Screen`'s `footer`.** That keeps it reachable above the keyboard and in the same place on every screen. A primary button anywhere else fails the test. In development it also logs an error. *(tested)*
- Label buttons with a verb and an object: "See prices", "Choose Standard", "Save place". When an action leaves the app, name the destination: "Book Standard on Meter", "Finish payment on Meter".
- While an action runs, keep the button in place. Pass `busy` and a `busyLabel` ("Opening Meter…"). Never swap it for a bare spinner.
- Disable the primary button until its input is valid. Don't hide it.
- Confirm destructive actions with a second step: an alert, or a second button such as "Confirm cancellation" beside a tertiary "Keep ride".
- Every touch target is at least 44 × 44 pt. Rows, chips and steppers in the kit already meet this.

## Color

- Colors come from `colors` in src/colors.ts and follow the system appearance by themselves. On iOS each token is a UIKit semantic color (`PlatformColor`: `systemGroupedBackground`, `secondarySystemGroupedBackground`, `tertiarySystemFill`, `label`, `secondaryLabel`…) or a `DynamicColorIOS` pair, so light mode, dark mode and Increase Contrast switch live with no re-render. Screens never call `useColorScheme` for color. Android takes the appearance at launch.
- No literal colors in screens or the kit, and nothing pins an appearance (`keyboardAppearance`, `themeVariant`, a light or dark `StatusBar`). Leave native controls such as `Switch`, the date picker and the keyboard on their system colors. A plain hex for one appearance goes in both palettes in src/theme.ts as a named token. *(tested)*
- The fleet color has two roles, worked out for each appearance. `fill` is the exact brand color on primary buttons and badges when it has 3:1 contrast against the background. `accent` is used for text, icons and tab tints. It moves toward white in dark mode, or toward black in light mode, until it has 4.5:1 contrast against raised surfaces. Labels on the fill switch between black and white, whichever reads better. *(tested)*
- A fleet without a valid color gets the label color as its accent and fill: white in dark mode, black in light mode.
- Blue (`colors.link`) is reserved for system-like actions such as Current location. Red is reserved for destructive actions and errors.

## Address search

- Tapping an address field turns the plan screen into a full-screen picker. The route card stays on top, the rest of the form and the primary button step aside, and "Done" in the header (or Return) closes it. Picking a place closes it too.
- Tapping a filled field selects its text, so typing replaces it, and iOS shows its clear button while editing.
- Before the rider types, the picker shows where search is looking (`MapContext`), then saved places. For pickup it also offers Current location.
- Fields suggest places and street addresses after 3 characters and a 300 ms pause. Results show the typed text in bold, and their distance when the rider's position is known, nearest first. A picked place keeps its coordinates and shows its name.
- The last row is always "Use “what you typed”" unless a result already matches it exactly, so a street address search doesn't find can still be chosen. Meter works out where it is when the rider sees prices.
- The suggestions come from Meter's `search_places` tool, so the app needs no maps key. The app sends at most 8 searches a minute and honors server rate limits. Saved addresses filter immediately. Edits cancel pending requests and only matching rows from the active field stay visible. If suggestions pause, the rider can still type an address. Connected builds identify Google Maps results separately from saved and manually entered addresses.

### Location on and off

- The app only reads the location permission when the plan screen opens. It never asks then. The question comes from the rider tapping "Use precise location". Once declined, that button opens Settings.
- **On:** pickup starts as Current location (blue, per Color), search sends the position as `near`, and results show distances.
- **Off:** search sends no position. The app requests `area: true` when supported so Meter can bias results toward the approximate city from the network. If the response includes an approximate `area`, the app labels it "Around Brooklyn, NY · approximate".
- The app sends only the optional arguments listed by `search_places`. It skips `area` with `near` because the device already supplies a label.

### Route preview

- Once every stop on the route is a picked place or Current location, the plan screen shows `RouteMap` under the route card: pickup circle, small dots for stops, drop-off square, joined by a curve in the brand tint. Typed text has no coordinates, so a route with any typed stop shows no map.
- The map is drawn in the app, with no maps SDK or key. Its streets are a backdrop and its curve only joins the stops; it never claims to be the driver's road.
- Its chip says "2.2 mi apart" (straight line) until the rider sees prices. After that it shows Meter's road time and distance for that route, "18 min · 3.3 mi", until the route changes. The Choose a ride summary shows the same line.
