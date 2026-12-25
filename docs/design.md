# Design rules

The app follows stock iOS in light and dark mode, whichever the rider's system uses. Grouped backgrounds, cards and a single tint carry the fleet's brand. Build every screen from the kit in [src/ui.tsx](../src/ui.tsx), the colors in [src/colors.ts](../src/colors.ts) and the type and spacing in [src/theme.ts](../src/theme.ts). `npm test` runs [tests/design-rules.test.mjs](../tests/design-rules.test.mjs), which fails when a screen breaks the structural rules below.

## Screens

- Every screen renders `<Screen>`. It owns scrolling, the safe area and the keyboard. Screens never import `ScrollView`, `FlatList`, `KeyboardAvoidingView` or `TextInput` from React Native. Use `Field` for text input. *(tested)*
- When the keyboard opens, `Screen` shrinks to the space above it. The footer sits on top of the keyboard and the content scrolls behind it. Taps on suggestions and buttons work while the keyboard is up.
- `hero` puts a map across the top of a screen, behind a transparent header. The content becomes a sheet over its lower edge. The map shrinks to a strip while the keyboard is up.
- Use `header` when the screen sits under a native stack header. Tab roots and full-screen pages leave it off and get a `LargeTitle`.

## Buttons and calls to action

| Variant | Use for | Look |
| --- | --- | --- |
| primary | The one action that moves the rider forward | 54 pt capsule in the fleet's fill color |
| secondary | A real alternative to the primary action | 48 pt raised gray capsule |
| tertiary | Navigation or a low-stakes extra ("Change ride", "Refresh") | 44 pt accent-colored text |
| destructive | Sign out, cancel a ride | Red text. Never filled |

- **Each screen has at most one primary button, and it goes in `Screen`'s `footer`.** That keeps it reachable above the keyboard and in the same place on every screen. A primary button anywhere else fails the test. In development it also logs an error. *(tested)*
- Label buttons with a verb and an object: "See rides", "Order Standard · $24.00", "Save place". A button that orders a ride names the ride and what the rider pays. When an action leaves the app, name the destination: "Book Standard on Meter", "Check out on Meter · $24.00".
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

## Booking a ride

Booking takes two screens: **Where to?** ([app/plan.tsx](../app/plan.tsx)) and **Order** ([app/order.tsx](../app/order.tsx)). Don't add a step between them. The ride being booked lives in [src/booking.tsx](../src/booking.tsx), and its rules in [src/trip.ts](../src/trip.ts). *(tested)*

- Start a ride with `book()` from `useTrip`. It opens Where to?, or goes straight to Order when both ends are known, as in a rebooking.
- Back always goes where the rider came from and never loses what they entered. Tapping a place on Order opens search on that field. Picking a place returns to the updated order. Going back leaves the order as it was.
- Order shows everything on one screen: the route on the map, the places, time, passengers and note, and the rides with their prices. The footer holds how it's paid, the button and the terms.
- Prices load as the screen opens and again when the route, time, passengers or savings change. Placeholders hold the list's place, and errors show where the prices would be, with a way to fix them.
- **One tap orders only what the rider has read.** Meter checks the chosen ride in the background with a dry run, which sends nothing to dispatch. The button works once the price, payment, cancellation policy and every note from that check are on screen. If the check has lapsed when the rider taps, the app runs it again and orders only if nothing changed. Otherwise it shows the new terms and waits for another tap.
- The payment row opens in place to switch savings or change the payment method. Don't send the rider to Wallet to finish an order.
- **An ordered ride opens its own details at once.** There is no confirmation screen: Ride details keeps the map where it was and says "Ride requested". Order only shows a result when there is no ride to open: a quote, a ride still to be paid for on Meter's page, or an answer that never came.
- Once the request is sent there is no way back to the order button, even if the result is unknown.

## Going back

- Back from a ride just ordered leads to the tab the rider started from. The search and order screens are gone, and so is the old ride if it was a rebooking.
- Opening a new trip replaces an unfinished one. Opening a ride from a notification replaces the ride on screen, but keeps an order in progress under it. These rules live in [src/stack.ts](../src/stack.ts). *(tested)*
- Open screens with `router.navigate`, never `router.push`, so a double tap opens one. *(tested)* Start trips with `book()`.
- Work that finishes after the rider has left a screen must not go back for them. Check `navigation.isFocused()` first.
- Canceling a ride stays on the ride, which then says "Ride canceled" and offers to rebook it.

## Address search

- The keyboard is up on the first empty field when the screen opens, the destination first. Picking a place moves to the next empty field, and the last one opens Order. Return takes the first result when it starts with the typed text, otherwise the text itself.
- "See rides" appears in the footer when both ends are filled and nothing is half-typed, so a rider who came back can go on without picking again.
- Tapping a filled field selects its text, so typing replaces it, and iOS shows its clear button while editing.
- Before the rider types, the screen shows saved places and where past rides went, then where search is looking (`MapContext`). For pickup it also offers Current location.
- Fields suggest places and street addresses after 3 characters and a 300 ms pause. Results show the typed text in bold, and their distance when the rider's position is known, nearest first. A picked place keeps its coordinates and shows its name.
- The last row is always "Use “what you typed”" unless a result already matches it exactly, so a street address search doesn't find can still be chosen. Meter works out where it is when the rider sees prices.
- The suggestions come from Meter's `search_places` tool, so the app needs no maps key. The app sends at most 8 searches a minute and honors server rate limits. Saved addresses filter immediately. Edits cancel pending requests and only matching rows from the active field stay visible. If suggestions pause, the rider can still type an address. Connected builds identify Google Maps results separately from saved and manually entered addresses.

### Location on and off

- The app only reads the location permission when the search screen opens. It never asks then. The question comes from the rider tapping "Use precise location". Once declined, that button opens Settings.
- **On:** pickup starts as Current location (blue, per Color), search sends the position as `near`, and results show distances.
- **Off:** search sends no position. The app requests `area: true` when supported so Meter can bias results toward the approximate city from the network. If the response includes an approximate `area`, the app labels it "Around Brooklyn, NY · approximate".
- The app sends only the optional arguments listed by `search_places`. It skips `area` with `near` because the device already supplies a label.

### Route preview

- `RouteMap` ([src/map.tsx](../src/map.tsx)) fills the top of Order and Ride details: pickup circle, small dots for stops, drop-off square, joined by a curve in the brand tint. The curve only joins the places. It never claims to be the driver's road.
- Picked places and Current location come with coordinates. The phone looks up typed, saved and past addresses, for drawing only. Meter still gets the address as written. If the points are farther apart than Meter's road distance allows, the lookup was wrong and no route is drawn.
- iPhone uses Apple Maps, which needs no key, in the preview and for every connected fleet. **Connected builds find places through Google, whose terms don't allow its places on or beside another company's map.** Meter accepts that risk by default. A fleet that doesn't can set `"maps": "drawn"` in rider.json and rebuild. Android always uses the drawn map, because Google's SDK needs a key.
- Keep Apple's logo and Legal link visible above the sheet.
- The chip says "2.2 mi apart" (straight line) until prices load, then Meter's road time and distance, "17 min · 2.9 mi".
