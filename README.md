# Meter Rider

An open-source iPhone and Android rider app for one Meter fleet. Built with Expo SDK 58, React Native, Expo UI and Expo Router native tabs and stacks. It looks like stock iOS dark mode, and the fleet's color is its one tint. The connected app uses the fleet's public name, logo, color, phone number and ride options.

<p>
  <img width="30%" alt="Home with fleet name and ride actions" src="docs/home.png">
  <img width="30%" alt="Ride options and prices" src="docs/choices.png">
  <img width="30%" alt="Review before booking" src="docs/review.png">
</p>

## Try it without dispatching a car

Use Node 24.3+ or 26, npm, and Xcode or Android Studio. Clone this repo and run these commands.

```sh
npm ci
npm run ios
# Or use npm run android
```

With no rider.json, local builds open **Harbor Cars**, an offline preview. Choose **Try preview → Where to? → See prices**. Choose a ride, confirm, open Activity, then review and cancel. The preview uses sample fares and in-memory bookings. It never calls a fleet or a payment service. Use a native build for the app-specific sign-in callback.

## Connect your fleet

In your Meter fleet dashboard, open **Rider app → Generate key** as the fleet owner. Copy the public setup key in place of YOUR_RIDER_APP_KEY below. You can also copy the full commands from that page.

```sh
npm run configure -- YOUR_RIDER_APP_KEY --check
npm run configure -- YOUR_RIDER_APP_KEY --id com.yourcompany.rider
```

The first command checks the live fleet profile. The second registers a public OAuth client for this app and writes rider.json. Rotate the key on the dashboard to retire the old setup link. Existing installations keep working. Use a unique lowercase app identifier that you control. If omitted, the tool derives a development identifier from the fleet ID. Use only brands you're authorized to distribute.

Keep rider.json with your build settings. Git ignores it and EAS includes it. Repeating setup for the same fleet and identifier reuses the client. To restore an existing registration on a different machine, copy the file or supply the same identifier and `--client PUBLIC_CLIENT_UUID`. The callback is exactly `com.yourcompany.rider://oauth` for that identifier. Setup never needs a fleet token or a Supabase secret. [See how access works](SECURITY.md).

For in-app payments, send Meter the client ID that `configure` prints so it can bind it to your fleet. For Apple Pay, create the merchant ID `merchant.<your app identifier>` in your Apple team, upload the certificate Meter's Stripe account issues for it, and add `--merchant merchant.com.yourcompany.rider` to `configure`. Without a merchant ID the payment sheet offers cards and Google Pay.

### Install on your phone

Start from a clean checkout with rider.json. If you previously generated native folders for the preview or changed the identifier, back up any native changes and regenerate the folders with `npx expo prebuild --clean`. This replaces the generated ios and android directories.

- **iPhone** — Connect a device to a Mac with Xcode signing configured. Run `npm run ios -- --device`.
- **Android** — Connect a phone with USB debugging enabled and run `npm run android -- --device`.
- **Internal distribution** — Run `npx eas-cli@latest init` once and save the project ID in app.json under expo.extra.eas.projectId if prompted. Run `npx eas-cli@latest build --profile preview --platform android` for an APK. Use `--platform ios` for registered Apple devices. EAS builds require a configured fleet.

Launch the rebuilt app and continue with Meter. **A configured build can create real bookings and cancellation fees.** Review the route, fare and payment policy before confirming. The profile refreshes on launch using the stable fleet ID. Changes to the installed app name, bundle ID, scheme or launcher artwork require a rebuild. Supply your own icon in app.json before store submission.

## Included

- Immediate and scheduled rides, optional stop, address suggestions as you type, opt-in foreground pickup location, passenger count, prices, promo entry, driver notes and quote requests.
- Review before sending a request. The fleet's settings determine payment. Once Meter binds the app's OAuth client to the fleet (`configure` prints the client ID), prepaid rides book with the rider's saved card, and **Pay for ride** opens Stripe's payment sheet in the app when a hold needs the rider. Until then, or when the fleet takes no card payments in apps, riders finish on Meter, including card setup. A checkout link alone is a draft. Check Activity after payment. Some prepaid flows require applying promotions on Meter.
- Activity shows the latest 50 fleet rides, including pending payments. Open a ride for status, driver details, manual refresh, available tracking, receipt and tip links, cancellation review or rebooking.
- Saved destinations and pickup notes live on this phone until sign-out. Wallet opens Stripe's payment sheet for the rider's Meter wallet once the app is bound, and Meter's page before that. Profile, quotes, hourly bookings and shuttle tickets use the fleet's hosted Meter pages. If the server does not advertise native quote requests, Get a quote opens the fleet’s hosted form. Browser pages can require separate sign-in. Sharing sends the public booking link without a referral reward.

This is an English-language starter. Automated trusted-contact sharing, earned referral credits, push notifications, native shuttle ticketing, live maps and store publishing are outside this release. For managed publishing, see Rider app in your Meter dashboard. Your business retains its own store accounts and approval decisions.

## App Store screenshots

[marketing/](marketing/README.md) draws seven branded App Store slides from a fleet file (name, color, logo, city, cars and a driver's first name) in five languages, with a studio to try a brand in the browser.

`npm run store -- rider_pk_…` builds the whole App Store listing from Meter's store kit for the fleet: the screenshots, the name, subtitle, description and keywords in every store language, and the Google Play listing files. It shows what would change in App Store Connect and writes only with `--upload`. See [Store listing from Meter](marketing/README.md#store-listing-from-meter).

## Development

Screens follow the [design rules](docs/design.md): every screen renders `Screen`, and its one primary button sits in the footer above the keyboard. `npm test` checks these rules.

```sh
npm run typecheck
npm test
npx expo install --check
npx expo-doctor
npx expo export --platform all
# With a running preview build and Maestro
maestro test e2e/
```

See [security, address search and optional crash reporting](SECURITY.md), [Meter's API](https://www.meterapp.co/docs/mcp), [Expo UI](https://docs.expo.dev/versions/latest/sdk/ui/) and [AuthSession](https://docs.expo.dev/versions/latest/sdk/auth-session/). MIT covers this repository's code. Meter services, fleet trademarks and third-party SDKs retain their own terms.
