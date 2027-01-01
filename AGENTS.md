# Working on Meter Rider

Setting up the app for a fleet rather than changing it? Follow [README.md](README.md). It lists what is free, what needs a Meter account and what only the fleet owner can provide. `npm run configure` without `--check` registers a client with Meter's live service, and a connected build makes real bookings. Get the owner's go-ahead first.

- Read [docs/design.md](docs/design.md) before changing any screen. Build with the kit in src/ui.tsx. Every screen renders `Screen`. The single primary button goes in its `footer` so it stays above the keyboard.
- Run `npm run typecheck` and `npm test` before sending changes. tests/design-rules.test.mjs enforces the screen and button rules. If a rule blocks a real need, change the rule and the kit together. Don't special-case a screen.
- Never add a secret to the app. Address search goes through Meter's `search_places` tool. Crash reports go through the scrubber in src/scrub.ts.
