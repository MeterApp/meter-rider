# Apple Pay for a fleet release

The rider saves a payment method with Stripe in the app. Apple Pay lets an eligible rider use a card already in Apple Wallet. This does not issue a card or add a pass to Apple Wallet. The Apple Pay merchant ID belongs to the fleet’s Apple team. Meter’s Stripe account processes the payment. One merchant ID can serve several apps in the same Apple team, so a second app there can reuse it and its certificate.

## Before provisioning

1. Register the explicit iOS bundle ID in the fleet’s Apple team. Configure the app with that identifier and the intended merchant ID. Have Meter verify and bind the OAuth client to the fleet.
2. On a trusted release machine, use a team App Store Connect key with access to Certificates, Identifiers & Profiles. Set `ASC_KEY_ID`, `ASC_ISSUER_ID` and `ASC_PRIVATE_KEY_PATH` pointing to the private .p8 file outside the checkout. Keep these out of builds, forks, public CI, logs and rider.json. Review the code and dependencies before providing credentials.
3. Preview the exact configuration. The second command only reads Apple’s API.

```sh
npm run configure -- YOUR_RIDER_APP_KEY --id com.example.rider --merchant merchant.com.example.rider
npm run apple-pay
```

## Provision and sign

Review the team, bundle and merchant before using `--apply`. The command can register the merchant ID and enable the Apple Pay capability. It does not edit signing profiles or revoke certificates.

```sh
npm run apple-pay -- --apply
```

Ask the Meter payments operator for a **fresh, single-use CSR** from [Stripe’s iOS certificate settings](https://dashboard.stripe.com/settings/ios_certificates). Stripe keeps the corresponding private key. Use the CSR for this merchant only. If the preview shows a processing certificate already exists, verify it with Meter and coordinate any rotation separately.

```sh
npm run apple-pay -- --csr "$HOME/secure/stripe.csr"
npm run apple-pay -- --apply --csr "$HOME/secure/stripe.csr" --out "$HOME/secure/apple-pay.cer"
```

The output directory must exist. The script requests the first standard Apple Pay processing certificate and refuses to overwrite an output file. If a request is interrupted, check Apple for the certificate before trying again. Download an issued certificate from Apple if necessary. Send the .cer to the operator for upload to the same Stripe account. Track its expiration and plan renewal before it expires.

In Apple Developer, verify that the App ID has Apple Pay enabled **and the correct merchant selected**. Enabling the capability alone does not verify the association. Refresh provisioning profiles and rebuild the app. Confirm the signed app and its profile authorize `com.apple.developer.in-app-payments` for the configured merchant. Never distribute a build until the association and certificate are verified.

## Verify on a device

Use an approved Stripe test environment and an Apple Pay capable iPhone with Wallet configured. The offline preview cannot test Stripe. In Wallet, cancel setup, then save a method. Reopen the sheet and verify it appears. Review a prepaid ride, verify the expected default and cancel before dispatch. Check bank authentication returns to the sheet. Sign out and confirm a different rider cannot see the first rider’s methods. Also test a build without a merchant ID for card-only iOS setup.

See [Apple’s merchant and certificate API](https://developer.apple.com/documentation/appstoreconnectapi/managing-payment-processing-certificates/), [Apple Pay capability setup](https://developer.apple.com/help/account/capabilities/configure-apple-pay) and [Stripe’s React Native integration](https://docs.stripe.com/apple-pay?platform=react-native).
