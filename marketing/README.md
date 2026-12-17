# Fleet App Store screenshots

Seven App Store slides for a fleet's rider app, drawn in HTML from one fleet file: its name, brand color,
logo, city, ride options, cars and top drivers. Every slide re-colors itself from the brand color with the
same rules as the app ([docs/design.md](../docs/design.md)), and every word comes from `translations/`.
It follows Meter's rider screenshot kit: `{{placeholders}}` in translations, numbers, money and dates
formatted with `Intl`, a fit check, and headless Chrome at App Store sizes.

|     | Slide         | Shows                                                                                  |
| --- | ------------- | -------------------------------------------------------------------------------------- |
| 01  | Hero          | Brand ground, logo, the fleet's cars beside the Home screen                            |
| 02  | Upfront fares | Choose a ride, with the first ride's car and fixed price                               |
| 03  | Our drivers   | The top three drivers' first names, ratings and rides, then the assigned-driver screen |
| 04  | Our fleet     | Each ride option as a car with its seats                                               |
| 05  | Reserve ahead | Plan your ride for later, with the pickup date and time                                |
| 06  | Activity      | Upcoming and past rides, with a receipt                                                |
| 07  | Ride local    | Years in the city, cars on the road, rating, local drivers and Call dispatch           |

## Studio

Try a brand in the browser. Edit the name, color, city, logo and drivers; the gallery redraws in any
language and device. **Copy fleet.json** copies what you made.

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

- `name`, `short`, `color` (`#RRGGBB`), `logo`, `city`, `since`, `phone`, `currency`, `cars_on_road`,
  `driver_count`, `rating`.
- `rides`: at least three, in the order the app lists them. `body` is `sedan`, `executive`, `suv` or `van`
  for the drawn car; `paint` its color; `livery: true` adds a stripe in the brand color; `image` replaces
  the drawing with a photo (a transparent side view at 400:164 looks best).
- `drivers`: at least three, best first. Only first names. `photo` replaces the initial; the first driver's
  `car` and `plate` appear on the assigned-driver screen.
- `story`: the sample trip and saved places, in the fleet's own city.

Images are paths relative to the fleet file or `https` URLs. Later these values can come from the fleet's
Meter profile: car photos, driver first names and ratings, years in service.

## Copy and languages

`translations/en.json` is the source. The other files are English, Spanish, German, Arabic and Japanese for
now; a missing string or changed placeholder fails before anything renders. Fleet names, cities,
addresses, ride names and driver names stay as written; money uses the fleet's currency in the locale's
format. Add a language in `src/locales.mjs` with its App Store Connect code.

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
