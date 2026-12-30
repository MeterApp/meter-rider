# Fleet App Store screenshots

Seven App Store slides for a fleet's rider app, drawn in HTML from one fleet file: its name, brand color,
logo, city, ride options, cars, one driver's first name and the addresses shown in the phone. Every slide
re-colors itself from the brand color with the same rules as the app ([docs/design.md](../docs/design.md)),
and every word comes from `translations/`. The slides show no prices, phone numbers, ratings or years in
service. It follows Meter's rider screenshot kit: `{{placeholders}}` in translations, dates and numbers
formatted with `Intl`, a fit check, and headless Chrome at App Store sizes.

|     | Slide         | Shows                                                                               |
| --- | ------------- | ----------------------------------------------------------------------------------- |
| 01  | Hero          | Brand ground, logo, three of the fleet's cars beside the Home screen                |
| 02  | Easy booking  | The fleet's ride options, with the first option's car and seats                     |
| 03  | Our drivers   | Two drivers' first names, then the assigned-driver screen                           |
| 04  | Our fleet     | Up to four of the fleet's cars, each with its ride option and seats                 |
| 05  | Reserve ahead | Plan your ride for later, with the pickup date and time                             |
| 06  | Activity      | Upcoming and past rides, with the next ride and its driver                          |
| 07  | Support local | A local business, drivers from the neighborhood, booked direct, and the two drivers |

## Studio

Try a brand in the browser. Edit the name, color, city, logo, ride options, cars, driver names and addresses; the
gallery redraws in any language and device. **Copy fleet.json** copies what you made.

```bash
python3 -m http.server 4173 --directory marketing
```

Then open http://localhost:4173/studio.html.

## In Meter's console

The fleet's Rider app page in Meter draws its store preview from these same pages. `marketing/` is the package
`@meterapp/rider-store-slides`, which Meter installs from this repository at a pinned commit:

```js
import { previewSlides } from '@meterapp/rider-store-slides'
const { slides, width, height } = previewSlides({ kit, locale: 'de-DE', device: 'iphone-6.9' })
// slides: [{ id: '01-hero', html }]: each a standalone page at width × height, as render.mjs screenshots it
```

It reads no files, so the CSS and translations reach it through `src/assets.mjs`. After editing `src/*.css` or
`translations/`, run `node marketing/scripts/assets.mjs`; the tests fail while that file is stale. Bump the
version in `marketing/package.json` when the slides change, then update the pinned commit in Meter.

## Render the PNGs

Needs Google Chrome (or `CHROME_BIN`), nothing to install.

```bash
node marketing/render.mjs --fleet path/to/fleet.json
```

```bash
node marketing/render.mjs --locales en,ar --devices iphone-6.9 --slides 01,03
```

Output is `marketing/out/<fleet>/<device>/<App Store locale>/NN-id.png` (ignored by git) with an
`index.html` to review them. Devices: `iphone-6.9` (1320 × 2868), `iphone-6.5` (1284 × 2778) and `ipad-13`
(2064 × 2752); App Store Connect scales the 6.9-inch and 13-inch sets for the rest. `--html` writes the
pages only, without Chrome.

## The fleet file

See [fleets/harbor-cars.json](fleets/harbor-cars.json). Two samples are included, one with a dark brand
color to show the lightened accent.

- `name`, `short`, `color` (`#RRGGBB`), `logo`, `city`, and `livery: true` for a stripe in the brand color
  on drawn cars.
- `rides`: the fleet's ride options as Meter's rider profile lists them (`ride_catalog`): `name`,
  `service_class` (standard, xl, premium, premium_suv, van, accessible, pet_friendly or custom) and
  `capacity`. The phone's ride list shows the first four in order. The class picks the car shape: a sedan
  for standard, pet friendly and custom; an SUV for xl and premium SUV; an executive sedan for premium; a van
  for van and accessible. A standard, pet friendly or custom option says nothing about the car, so it is drawn as a
  van above seven seats and otherwise shows one of the fleet's own cars before a drawn sedan.
- `vehicles`: the fleet's own cars, as Meter keeps a driver's car: `year`, `make`, `model`, `color`, and
  optional `plate` and `image`. The hero, fleet and closing slides show up to four of them, one per make and
  model with different shapes first. The shape comes from the model (Suburban is an SUV, Sienna a van,
  Continental an executive sedan; anything unknown is a sedan; `body` overrides it) and the paint from the
  color in Meter's car image palette. Each car is shown with a ride option of its shape, cars of one shape
  taking turns across those options; `ride` names one outright. With no vehicles, each ride option is drawn
  by its shape and named for the option.
- `drivers`: one first name is enough. Without a second, one is picked from a list of common first names
  by a hash of the fleet and first driver, so it looks random but stays the same on every render. `photo`
  replaces the initial; `vehicle` is the index of the first driver's car, shown with its plate on the
  assigned-driver screen.
- `story`: the addresses in the phone, in the fleet's own city: `pickup`, `dropoff`, `home`, `work` and
  `past`, a list of recent destinations.

Images are paths relative to the fleet file or `https` URLs; a transparent side view at 400:164 looks best.
Meter's `/api/car-images` draws a fleet's cars by year, make, model and color, but answers only a signed-in
user or a server-signed URL, so a vehicle's `image` is where such a URL goes when Meter supplies one.

## Store listing from Meter

Meter generates a fleet's store kit from what the fleet already shows the public: its name, brand color, icon,
city, ride options, published drivers' first names and their cars, plus App Store and Google Play listing text in
every store language, within each store's limits. One command turns it into a listing:

```bash
npm run store -- rider_pk_…
```

1. Fetches `GET https://www.meterapp.co/api/rider/fleets/{rider_pk_key}/store-kit` (`--api` for another host), or
   reads a kit downloaded from the fleet's Rider app page with `--kit store-kit.json`.
2. Writes `kit.fleet` as `fleet.json` and renders the iPhone 6.9" screenshots (`--devices iphone-6.9,ipad-13` when
   the app supports iPad) in every screenshot language the listing needs. The kit only names the fleet's service
   areas, so the phone's pickup, destination, home and work come from those areas and the city; a fleet with no
   published driver gets a stand-in first name. The command says what it filled. For real addresses pass
   `--overrides overrides.json`, merged over the kit's fleet: `{"story": {"pickup": "212 Dean St", "dropoff":
"JFK Terminal 4"}}`. A fleet without a city or ride options stops with the kit issue to fix in Meter.
3. Writes the metadata as files under `metadata/`: App Store in fastlane deliver's layout
   (`ios/<locale>/name.txt`, `subtitle.txt`, `promotional_text.txt`, `description.txt`, `keywords.txt`,
   `release_notes.txt`, `privacy_url.txt`, `support_url.txt`, `marketing_url.txt`) and Google Play in fastlane
   supply's (`android/<locale>/title.txt`, `short_description.txt`, `full_description.txt`). Uploading the Play
   listing is not automated yet.
4. Reads the app's editable version in App Store Connect and prints the plan: the categories, each locale's name,
   subtitle and privacy URL, its description, keywords, promotional text, What's New (left out on an app's first
   version, where Apple refuses it), support and marketing URL, and its screenshot set. Only fields that differ
   are sent; a set whose screenshots match byte for byte is left alone.
5. With `--upload`, applies that plan: it updates or creates each localization and replaces each screenshot set
   whole, in slide order, waiting until Apple has processed every image.

**Screenshots per locale.** The kit's App Store locales show the screenshots of their own language (`es-MX`,
`de-DE`, `ar-SA`, `ja`), of the same language where the kit has one (`es-ES` shows the `es-MX` slides), and
English elsewhere. A locale that shows the same slides as the app's primary locale gets no set of its own, so the
App Store falls back to the primary one; a set left there from before is removed. `--locales en-US,es-MX` limits
the run.

**App Store Connect.** The app is `--app-id`, else the `asc_app_id` the white-label lane recorded in
`~/.skillhook/fleet-rider/<fleet_id>/ios/release.json`. The API key is the lane's: `ASC_KEY_ID`, `ASC_ISSUER_ID`
and `ASC_PRIVATE_KEY_PATH` (or `ASC_PRIVATE_KEY_B64`), with App Manager access. Without a key or an app ID, or with
`--offline`, the dry run plans every field as set without reading Apple. Output goes to
`marketing/out/store/<fleet_id>/` (`--out` to change it); `--skip-render` reuses the PNGs there.

## Copy and languages

`translations/en.json` is the source. The other files are English, Spanish, German, Arabic and Japanese for
now; a missing string or changed placeholder fails before anything renders. Fleet names, cities,
addresses, ride names and driver names stay as written; dates and numbers use the locale's format. Add a language in `src/locales.mjs` with its App Store Connect code.

**Fit.** Headlines take at most three lines and subtitles two; they step down to 76 % first. Text in the
phone or a card that overflows sideways steps down with its row (to 78 %). What still doesn't fit fails the
run with the language and slide; shorten the copy. Arabic mirrors the layout and isolates Latin names;
Japanese breaks between phrases. Render on macOS for SF Pro.

## Editing

- `src/slides.mjs`: slide layouts and their callout cards. `src/screens.mjs`: phone screens.
- `src/store.css` lays slides out on a 1320-wide stage scaled to each device; `src/phone.css` holds the
  app's dark tokens.
- `src/art.mjs` draws cars, initials and monograms. `src/color.mjs` mirrors `src/theme.ts`;
  `tests/marketing.test.mjs` fails if they drift.
- Inside the phone, show only what the app shows. Fleet photos and numbers go in the cards around it.
