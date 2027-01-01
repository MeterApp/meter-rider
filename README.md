# Meter Rider

An open-source, white-label taxi booking app for iPhone and Android. A taxi, limo, black car or shuttle company that runs on [Meter](https://www.meterapp.co/fleet) uses it to give riders an app under its own name, logo and color. Built with Expo SDK 58, React Native, Expo UI and Expo Router native tabs and stacks. It looks like stock iOS in light and dark mode, following the system, and the fleet's color is its one tint. The connected app uses the fleet's public name, logo, color, phone number and ride options.

<p>
  <img width="30%" alt="Home with fleet name and ride actions" src="docs/home.png">
  <img width="30%" alt="Choosing where to go, with suggestions as you type" src="docs/search.png">
  <img width="30%" alt="The route on a map, rides, payment and the order button on one screen" src="docs/order.png">
</p>

## What's free and what needs a Meter account

| You want to | You need | Cost |
| --- | --- | --- |
| Read, change or fork the code | Nothing | Free, [MIT](LICENSE) |
| Run the offline preview, with your own name and color | Nothing | Free, no account |
| Connect the app to your fleet | A Meter fleet with a published profile, and a setup key from its owner | [Meter Fleet plan](https://www.meterapp.co/pricing), with a free trial for first-time subscribers |
| Take card payments in the app | Meter Pay, and [Meter's binding](#enable-in-app-payments) of your app to your fleet | [One processing fee per payment](https://help.meterapp.co/en/articles/14053495-about-meter-pay). [Fleet Pricing](https://help.meterapp.co/en/articles/10453928-fleet-pricing) says app rides carry no commission |
| Have Meter build and publish the app | An active Meter Fleet plan | [Included](https://help.meterapp.co/en/articles/19157192-publish-a-rider-app-under-your-fleet-s-name) |
| Put the app in the stores | Your own company developer accounts | Paid to [Apple](https://developer.apple.com/programs/enroll/) each year and [Google](https://support.google.com/googleplay/android-developer/answer/6112435) once |

This app books through Meter. It doesn't include a dispatch backend and doesn't work with another one.

**No fleet on Meter yet?** [Start one](https://www.meterapp.co/fleet/onboarding) from your business name or website. You can look at a draft before making an account, and create a setup key before you subscribe.

## Two ways to get your app

1. **Meter builds it.** The fleet owner opens [Rider app](https://www.meterapp.co/app/fleet/rider-app) in the dashboard, generates a key, invites Meter to the company's store account and chooses **Request release help**. You don't need this repository. [Follow the guide](https://help.meterapp.co/en/articles/19157192-publish-a-rider-app-under-your-fleet-s-name).
2. **You build it.** Use this repository to change the app or run your own releases. The steps are below.

Either way the company owns the app and its store accounts. Choose the first unless you want to change the code.

**Setting this up for someone else, or as an AI agent?** You can do the preview, the icons and the checks alone. Ask the fleet owner for these, because each needs their sign-in or decision:

- The setup key, which starts with `rider_pk_`, from the [Rider app page](https://www.meterapp.co/app/fleet/rider-app). Only the fleet owner can create it.
- A permanent app identifier based on a domain they own, such as `com.yourcompany.rider`.
- Square 1024 × 1024 PNG icons.
- Apple and Google developer accounts in the company's name. A D-U-N-S number can take up to 30 days, so start there.

## Try it without dispatching a car

Use Node 24.3+ or 26, npm, and Xcode or Android Studio. Clone this repo and run these commands.

```sh
npm ci
npm run ios
# Or use npm run android
```

With no rider.json, local builds open **Harbor Cars**, an offline preview. Choose **Try preview → Where to?**, type `1250 broadway` and pick it. Choose a ride and tap **Order**, then open the ride and cancel it. The preview uses sample fares and in-memory bookings. It never calls a fleet or a payment service. Use a native build for the app-specific sign-in callback.

### Add your icon and preview your brand

Create `brand.json` beside package.json. Every field is optional. Git ignores this file and the `brand/` folder, and EAS includes them.

```json
{
  "name": "Your Company",
  "color": "#0b6e4f",
  "logo": "https://example.com/logo.png",
  "icon": "./brand/icon.png",
  "androidIcon": "./brand/android-icon.png"
}
```

- `icon` and `androidIcon` set the launcher icons of every build. Use 1024 × 1024 PNGs. The iPhone icon can't have transparency. The Android icon is a transparent foreground drawn over `color`, so keep the artwork in the middle two thirds.
- `name`, `color` and `logo` dress the offline preview only. A connected app uses the name, color and logo in the fleet's [website settings](https://www.meterapp.co/app/fleet/website).

Rebuild the app after changing the file.

## Connect your fleet

In your Meter fleet dashboard, open [**Rider app → Generate key**](https://www.meterapp.co/app/fleet/rider-app) as the fleet owner. The fleet's profile must be published. Copy the public setup key in place of YOUR_RIDER_APP_KEY below. You can also copy the full commands from that page.

```sh
npm run configure -- YOUR_RIDER_APP_KEY --check
npm run configure -- YOUR_RIDER_APP_KEY --id com.yourcompany.rider
```

The first command reads the public fleet profile and changes nothing. The second registers a public OAuth client with Meter's live service and writes rider.json, so run it once you have settled on the identifier. Rotate the key on the dashboard to retire the old setup link. Existing installations keep working. Use a unique lowercase app identifier that you control. If omitted, the tool derives a development identifier from the fleet ID. Use only brands you're authorized to distribute.

Keep rider.json with your build settings. Git ignores it and EAS includes it. Repeating setup for the same fleet and identifier reuses the client. To restore an existing registration on a different machine, copy the file or supply the same identifier and `--client PUBLIC_CLIENT_UUID`. The callback is exactly `com.yourcompany.rider://oauth` for that identifier. Setup never needs a fleet token or a Supabase secret. [See how access works](SECURITY.md).

### Enable in-app payments

Email the client ID printed by `configure` to hello@meterapp.co and ask Meter to verify it and bind it to your fleet. Meter does this step by hand. Before it, the app books rides that need no payment up front, prepaid rides finish on Meter's website, and riders see Meter's sign-in page. After it, riders pay in the app and sign in on a page with your fleet's name. **Account → Wallet → Payment methods** opens Stripe’s native PaymentSheet once bound. A rider with no usable card can also add one on the order screen. Saving a method does not book a ride. Unbound apps explain that setup is unavailable and never open a browser from Wallet.

Apple Pay is optional. Use the fleet’s own merchant ID with `configure --merchant`. Follow the [Apple Pay release steps](docs/apple-pay.md) to preview App Store Connect changes with `npm run apple-pay`, complete the Stripe certificate exchange and check the signed build. Card setup works without Apple Pay.

### Turn on notifications

Optional. Riders get trip updates, and offers if they ask for them, from your own app. [Set up notifications](docs/push.md) with your company's Apple push key for iPhone and the file Meter gives you for Android.

### Install on your phone

Start from a clean checkout with rider.json. If you previously generated native folders for the preview or changed the identifier, back up any native changes and regenerate the folders with `npx expo prebuild --clean`. This replaces the generated ios and android directories.

- **iPhone** — Connect a device to a Mac with Xcode signing configured. Run `npm run ios -- --device`.
- **Android** — Connect a phone with USB debugging enabled and run `npm run android -- --device`.
- **Internal distribution** — Run `npx eas-cli@latest init` once and save the project ID in app.json under expo.extra.eas.projectId if prompted. Run `npx eas-cli@latest build --profile preview --platform android` for an APK. Use `--platform ios` for registered Apple devices. EAS builds require a configured fleet.

Launch the rebuilt app and continue with Meter. **A configured build can create real bookings and cancellation fees.** Review the route, fare and payment policy before confirming. The profile refreshes on launch, on return to the app and every five minutes while active using the stable fleet ID. iPhone shows routes on Apple Maps. Read [the note on Google's terms](docs/design.md#route-preview); `"maps": "drawn"` in rider.json uses the drawn map instead. Changes to the installed app name, bundle ID, scheme or launcher artwork require a rebuild. Add [your own icon](#add-your-icon-and-preview-your-brand) before store submission.

## Availability and app reviews

- If Meter reports that the fleet is unavailable, riders can contact the fleet before signing in. The app prefers the public contact number, then dispatch, then the published contact page. Run `configure` again before rebuilding to save a public fallback number in `rider.json` for an unpublished or removed profile. Without a saved number, an unpublished profile has no contact action. For a temporary booking pause, riders can still manage existing rides in Activity.
- Meter can require a newer native release through `rider_app_updates` on the public fleet profile. The rule must match the platform and bundle or package identifier. A version below `minimum_version`, or the same version below an optional `minimum_build`, opens a blocking screen with a store link and **Check again**. Meter needs the numeric `app_store_id` for iOS. Publish the replacement everywhere first. Only builds with this check can respond.
- Connected release builds request a native store review once per fleet on the device after a newly booked ride’s details stay visible for three seconds. Leaving the screen or switching apps cancels the prompt. Quotes, unpaid checkout steps and previews do not qualify. The optional `store_review_requested` event counts requests. The store decides whether to show the prompt.

## Included

- Immediate and scheduled rides, optional stop, address suggestions as you type, opt-in foreground pickup location, passenger count, prices, promo entry, driver notes and quote requests.
- Two screens to book: where to, then the route, rides, payment, terms and order button together. Meter checks the ride before the button works, so one tap orders exactly what is shown. The fleet's settings determine payment. Once Meter binds the app's OAuth client to the fleet (`configure` prints the client ID), prepaid rides book with the rider's saved card, and **Pay for ride** opens Stripe's payment sheet in the app when a hold needs the rider. If Meter returns a hosted checkout draft, the button says **Check out on Meter** and opens that page. The ride isn't booked until the rider pays there. Check Activity after payment. Some prepaid flows require applying promotions on Meter.
- Activity shows the latest 50 fleet rides, including pending payments. Open a ride for status, driver details, manual refresh, available tracking, receipt and tip links, cancellation review or rebooking.
- Trip updates and offers as notifications, with the rider's choices in Account. They need a build set up for them. [Set up notifications](docs/push.md).
- Saved destinations and pickup notes live on this phone until sign-out. Profile, quotes, hourly bookings and shuttle tickets use the fleet's hosted Meter pages. If the server does not advertise native quote requests, Get a quote opens the fleet’s hosted form. Browser pages can require separate sign-in. Sharing sends the public booking link without a referral reward.

This is an English-language starter. Automated trusted-contact sharing, earned referral credits, native shuttle ticketing, live driver maps and store publishing are outside this release. For managed publishing, see Rider app in your Meter dashboard. Your business retains its own store accounts and approval decisions.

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
