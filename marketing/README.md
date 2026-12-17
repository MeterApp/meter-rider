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
  for van and accessible.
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
