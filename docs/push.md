# Notifications

A connected app can receive two kinds of notification from Meter, both under the fleet's name and icon.

- **Trip updates**: driver assigned, on the way, outside, and changes to the ride. On once the rider allows notifications.
- **Offers** the fleet writes in its Meter dashboard. Off until the rider turns them on in **Account → Notifications**, where they also choose how many they get a week. [Apple requires that choice](https://developer.apple.com/app-store/review/guidelines/#push-notifications) and a way to undo it.

Tapping a trip update opens the ride. Tapping an offer opens the order with its destination and promo code filled in.

Meter sends through Firebase Cloud Messaging, so the app needs a registration in the Firebase project Meter sends from. Without the files below the app builds and works as before. It has no notification settings and never asks for permission. Riders still get texts and email from Meter.

## Set up

1. Meter must have [bound the app](../README.md#enable-in-app-payments) to your fleet.
2. **iPhone.** In your company's Apple Developer account, create a key with Apple Push Notifications service turned on ([Apple's steps](https://developer.apple.com/help/account/capabilities/communicate-with-apns-using-authentication-tokens/)). One key covers every app in the account. Turn on Push Notifications for the app identifier.
3. Ask hello@meterapp.co for notifications, with your app identifier. Meter registers the app and arranges a private way to receive the .p8 key, its key ID and your team ID. Never email the key or add it to this project.
4. Put the files Meter returns beside package.json. Git ignores both and EAS includes them.
   - `GoogleService-Info.plist` turns on notifications for iPhone.
   - `google-services.json` turns them on for Android.
5. Regenerate the native folders with `npx expo prebuild --clean` and build. The build stops if a file belongs to a different app identifier.

The files identify the Firebase app and hold no secret. The .p8 key is one.

Your App Store privacy answers and Google Play data safety form should list the device ID, linked to the rider and used for app functionality. If you send offers, add advertising or marketing.

## Check a build

Use a real phone. Notifications don't reach the iOS Simulator reliably.

1. Open a ride and choose **Know when your car is here**, then allow notifications.
2. Assign a driver from the dashboard. The update should arrive under your app's name, and a tap should open that ride.
3. Turn on offers in **Account → Notifications** and send one from the dashboard. A tap should open the order with the destination and code.
4. Sign out. Nothing more should arrive.
