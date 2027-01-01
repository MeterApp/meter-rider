# Security and data handling

## What a fleet key does

`rider_pk_<random UUID>` is a public setup alias issued by a fleet owner. It resolves through the public rider profile endpoint. It may appear in request logs. Rotation stops future lookups by that alias. The compiled app retains the stable fleet ID and the OAuth client ID. The app checks that the returned fleet matches, submits that ID when requesting rides, requests only the rider's fleet-filtered history and checks the fleet on the response. It accepts a booking ID for details or cancellation only after seeing it in that history. Meter must authorize every action.

A modified app can change those filters. **The key grants no privileges and cannot prove fleet ownership.** The OAuth grant belongs to the rider and can be broader than one fleet. Publish only builds you control. Meter verifies the signed-in rider and checks the token’s client ID against a revocable fleet binding for native payments. A public client ID can be copied. This check alone cannot attest to the installed binary. Use separate registrations for independently released apps and revoke retired bindings. For stronger abuse protection Meter can require server-verified app attestation in addition to rider authorization.

## Sign-in and payments

- The setup tool resolves the public profile, then uses [public native client registration](https://www.meterapp.co/docs/authentication) once per configured application. It saves the public client ID, identifier, fleet ID, display name, public fleet contact number when available and optional Apple merchant ID. Don't add private fields to rider.json. The project validates that file before bundling.
- The phone uses [Expo AuthSession](https://docs.expo.dev/versions/latest/sdk/auth-session/) with authorization code, PKCE S256, random state and an app-specific callback. Meter handles sign-in and consent in the system browser. The [Meter Rides metadata](https://www.meterapp.co/.well-known/oauth-protected-resource/api/mcp/rider) identifies the [Supabase authorization server](https://cjfmupwspycojnqyfxbx.supabase.co/auth/v1/.well-known/oauth-authorization-server). The app pins that issuer and requests the published scopes and rider resource. There is no client secret.
- Direct Supabase SDK sign-in can use a [publishable key](https://supabase.com/docs/guides/getting-started/api-keys) with server-side authorization and row-level security. This client uses Meter's delegated OAuth flow to keep phone verification, credentials and account recovery on Meter. Never ship a service role key, fleet management token, Stripe secret or Sentry upload token.
- Access tokens live in memory. The refresh token is stored with [SecureStore](https://docs.expo.dev/versions/latest/sdk/securestore/) and refreshed on demand. Signing out clears local credentials, notes, places and in-memory history. It does not revoke the OAuth grant or clear browser cookies. SecureStore can persist across iOS reinstalls. On shared devices sign out of the browser separately.
- The app uses the published [Meter SDK](https://www.npmjs.com/package/@meterapp/meter-sdk) to call the rider endpoint. Each request is checked with a dry run first, and the order screen shows the resulting price, payment, cancellation policy and notes beside the button. If that check lapses, the app repeats it and submits only if nothing changed. A confirmation is consumed once, with no blind replay after a network failure. Check Activity and the fleet website before resubmitting.
- For native payments, Meter creates the rider’s Stripe SetupIntent or the booking’s PaymentIntent. The app passes the publishable key and short-lived client secrets to [Stripe PaymentSheet](https://docs.stripe.com/payments/accept-a-payment?platform=react-native&ui=payment-sheet) in memory. Stripe handles card entry. Never log the response, callback URL or client secrets. On sign-out the app cancels pending setup and resets Stripe’s customer state.
- The wallet is shared across Meter fleets. Saving authorizes future use under the booking terms. Meter’s webhook sets the default after Stripe confirms setup. If it hasn’t arrived yet, wait and review again. A bank may require its own authentication step. The app forwards Stripe return URLs to the SDK and never treats a link as proof of payment. Hosted checkout pages open only from a button that names Meter, and are restricted to HTTPS on meterapp.co or www.meterapp.co.
- Keep Apple signing keys and App Store Connect credentials on a trusted release machine outside the project and Expo environment. See [Apple Pay](docs/apple-pay.md).

## Address suggestions

The phone filters the rider’s saved addresses immediately. After three characters and a 300 ms pause, it sends the query to Meter’s authenticated `search_places` tool. Meter returns up to five places with coordinates. Servers with Google Places Autocomplete (New) use predictions and Place Details. Older servers use Text Search. No maps credential ships in the app. The app limits requests to eight per minute, leaving room for manual address lookups under Meter’s shared limits. Editing cancels stale requests. Canceled requests may already count toward the quota. Only matching suggestions in the current picker remain visible while typing. The app keeps no history of Google responses.

With foreground location permission the planner reads the position, reverse-geocodes it using the platform service and can include coordinates for nearby search. Without permission it sends no device position. When the server supports it, the app asks for the approximate area so Meter can use network-derived city information for nearby suggestions. To draw the route, the phone's platform geocoder (Apple or Google) looks up typed, saved and past addresses that have no coordinates. On iPhone, Apple Maps also receives the area shown, unless rider.json has `"maps": "drawn"`. The route and notes submitted to Meter can reach dispatch. The fleet logo host can see ordinary image requests.

Keep the [Google Maps attribution](https://developers.google.com/maps/documentation/places/web-service/policies) visible, publish appropriate terms and privacy disclosures, and keep address text and coordinates out of diagnostics. Connected development builds print timing in milliseconds from the final edit to the response, including the debounce. Measure over cellular and Wi-Fi before tuning. Preview uses local data.

## Notifications

Off unless the build is [set up for them](docs/push.md). When the rider allows notifications, the app sends Meter the phone's push token (Apple's on iPhone, Firebase Cloud Messaging's on Android), platform, permission and app version. Meter keeps them for this rider and this fleet only. Sign-out deletes them. iPhone notifications go from Meter to Apple. Android uses Google Play services. No analytics SDK is included.

Meter checks the signed-in rider and the app's fleet binding on every request. A notification carries text and a ride or offer ID. The app treats the ID as a hint: it opens a ride only if that ride is in the rider's history with this fleet, and asks Meter for an offer's contents. Offers are off until the rider turns them on. Meter enforces the weekly limit the rider chose.

The Apple push key can send to every app in the company's Apple account. Keep it with your other signing keys, outside this project.

## Optional diagnostics

Both integrations are off by default and disabled in preview. Use a project and endpoint you control for each distribution. Set public values in your build environment, rebuild and test with synthetic data. Disclose collection, set retention limits and obtain any required consent before enabling it.

| Build setting | Effect |
| --- | --- |
| EXPO_PUBLIC_SENTRY_DSN | Sends native crashes, unhandled JavaScript errors and failed operations to your Sentry project. [The scrubber](src/scrub.ts) keeps only the error type, stack trace, release, OS, device model, operation and fleet ID. It drops exception messages, breadcrumbs, request data, user fields and extra context. Sessions, traces, screenshots, view hierarchy and replay are off. |
| EXPO_PUBLIC_ANALYTICS_URL | HTTPS endpoint accepting a JSON POST with only event and platform. No retries, persistent identifier or rider attributes. |

See [the event list and filter](src/telemetry.ts). Count prices_loaded and ride_requested to understand usage. review_opened now covers only cancellations. A request can return a checkout draft. Use server-side booking and payment results for conversion. Treat these anonymous events as untrusted, rate-limit ingestion and remember that network services may collect IP addresses and request metadata.

Only the DSN is public. Each publisher uses their own Sentry project; an open-source app can't hide a DSN and doesn't need to, since it only allows sending events. Set rate limits and inbound filters in Sentry. If configuring the optional [Sentry build plugin](https://docs.expo.dev/guides/using-sentry/), set SENTRY_ORG and SENTRY_PROJECT and keep SENTRY_AUTH_TOKEN in your private build secrets. Review source map uploads before enabling them. CI needs no service credentials.

Report suspected vulnerabilities privately to the repository maintainers. Keep rider details, raw service responses and authentication links out of public issues.
