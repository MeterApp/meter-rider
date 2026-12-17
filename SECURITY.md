# Security and data handling

## What a fleet key does

`rider_pk_<random UUID>` is a public setup alias issued by a fleet owner. It resolves through the public rider profile endpoint. It may appear in request logs. Rotation stops future lookups by that alias. The compiled app retains the stable fleet ID and the OAuth client ID. The app checks that the returned fleet matches, submits that ID when requesting rides, requests only the rider's fleet-filtered history and checks the fleet on the response. It accepts a booking ID for details or cancellation only after seeing it in that history. Meter must authorize every action.

A modified app can change those filters. **The key grants no privileges and cannot prove fleet ownership.** The OAuth grant belongs to the rider and can be broader than one fleet. Publish only builds you control. For an owner-verified distribution program, Meter would need to bind a verified app registration to the fleet, enforce that boundary and revocation on the server, and verify publishers. Rotating a public string in a mobile binary cannot do that.

## Sign-in and payments

- The setup tool resolves the public profile, then uses [public native client registration](https://www.meterapp.co/docs/authentication) once per configured application. It saves the public client ID, identifier, fleet ID and display name. Don't add private fields to rider.json. The project validates that file before bundling.
- The phone uses [Expo AuthSession](https://docs.expo.dev/versions/latest/sdk/auth-session/) with authorization code, PKCE S256, random state and an app-specific callback. Meter handles sign-in and consent in the system browser. The [Meter Rides metadata](https://www.meterapp.co/.well-known/oauth-protected-resource/api/mcp/rider) identifies the [Supabase authorization server](https://cjfmupwspycojnqyfxbx.supabase.co/auth/v1/.well-known/oauth-authorization-server). The app pins that issuer and requests the published scopes and rider resource. There is no client secret.
- Direct Supabase SDK sign-in can use a [publishable key](https://supabase.com/docs/guides/getting-started/api-keys) with server-side authorization and row-level security. This client uses Meter's delegated OAuth flow to keep phone verification, credentials and account recovery on Meter. Never ship a service role key, fleet management token, Stripe secret or Sentry upload token.
- Access tokens live in memory. The refresh token is stored with [SecureStore](https://docs.expo.dev/versions/latest/sdk/securestore/) and refreshed on demand. Signing out clears local credentials, notes, places and in-memory history. It does not revoke the OAuth grant or clear browser cookies. SecureStore can persist across iOS reinstalls. On shared devices sign out of the browser separately.
- The app uses the published [Meter SDK](https://www.npmjs.com/package/@meterapp/meter-sdk) to call the rider endpoint. A preview is reviewed before confirmation. A confirmation is consumed once, with no blind replay after a network failure. Check Activity and the fleet website before resubmitting.
- Meter handles card collection, account verification, payment authorization and receipts. The app restricts handoff links to HTTPS on meterapp.co and www.meterapp.co. It never collects card details. Connected builds use live services.
- Address suggestions come from Meter's `search_places` tool, called with the rider's own sign-in. The app holds no Google or other maps key. Meter limits each rider to 10 searches a minute and 100 an hour. The app waits for 4 characters and a 600 ms pause, caches answers and pauses search for a minute after a refusal. Search text goes to Meter and its place provider.
- Location is requested only when you choose current pickup. The phone reverse-geocodes locally through the platform service. Check the resulting address. The route and any notes you submit go to Meter. Dispatch may receive them. The fleet's logo host can see ordinary image requests.

## Optional diagnostics

Both integrations are off by default and disabled in preview. Use a project and endpoint you control for each distribution. Set public values in your build environment, rebuild and test with synthetic data. Disclose collection, set retention limits and obtain any required consent before enabling it.

| Build setting | Effect |
| --- | --- |
| EXPO_PUBLIC_SENTRY_DSN | Sends native crashes, unhandled JavaScript errors and failed operations to your Sentry project. [The scrubber](src/scrub.ts) keeps only the error type, stack trace, release, OS, device model, operation and fleet ID. It drops exception messages, breadcrumbs, request data, user fields and extra context. Sessions, traces, screenshots, view hierarchy and replay are off. |
| EXPO_PUBLIC_ANALYTICS_URL | HTTPS endpoint accepting a JSON POST with only event and platform. No retries, persistent identifier or rider attributes. |

See [the event list and filter](src/telemetry.ts). Count prices_loaded, review_opened and ride_requested to understand usage. A request can return a checkout draft. Use server-side booking and payment results for conversion. Treat these anonymous events as untrusted, rate-limit ingestion and remember that network services may collect IP addresses and request metadata.

Only the DSN is public. Each publisher uses their own Sentry project; an open-source app can't hide a DSN and doesn't need to, since it only allows sending events. Set rate limits and inbound filters in Sentry. If configuring the optional [Sentry build plugin](https://docs.expo.dev/guides/using-sentry/), set SENTRY_ORG and SENTRY_PROJECT and keep SENTRY_AUTH_TOKEN in your private build secrets. Review source map uploads before enabling them. CI needs no service credentials.

Report suspected vulnerabilities privately to the repository maintainers. Keep rider details, raw service responses and authentication links out of public issues.
