# Pinfall

Collect tee and basket GPS on the phone. Open a course, stand on the spot, and tap **TEE** or **BASKET**. There is no account and no server.

Seeded courses:

- **Brandywine Creek State Park** (Wilmington, DE) — 18 holes. A/B lengths and pars come from the course chart. Holes 2, 12, and 17 have S and ALT tees. Hole 17 has no B basket. The map opens on the course area (39.80437, -75.57828), which is not saved as a pin.
- **Tamanend Park** (Southampton, PA) — 9 holes, all par 3, about 1,785 ft total. Per-hole lengths are blank. The map opens near the approximate first tee (40.18016, -75.03501). That point is not saved as the tee.
- **Tyler State Park** (Newtown, PA) — East 1–18 and West 19–36. Pars and lengths are blank so you can copy the signs. The map opens at the upper plantation parking lot. That point is not a tee or a basket.

Tamanend ships with the 18 saved tee and basket visits in `public/data/tamanend-pins.json`, so a new phone can show live distance to those baskets. Brandywine and Tyler stay empty until real readings are merged and published. A course center is never used as a pin. Readings you take on the phone stay on the phone until you send them.

## Run locally

```bash
npm install
npm run dev
```

The dev server is [http://127.0.0.1:43123/pinfall/](http://127.0.0.1:43123/pinfall/). The `/pinfall/` prefix matches the GitHub project Pages path. On the computer running it, `localhost` counts as a secure page, so the browser can ask for location.

```bash
npm test
npm run lint
npm run build
npm run preview
```

`npm test` covers haversine distance, the inverse-variance pin average (including outlier rejection and low-weight dragged guesses), GPS visit filtering, the Brandywine chart, and JSON backup round-trips.

## Build

```bash
npm run build
```

The static site is written to `dist/`. Routes use a hash (`/pinfall/#/c/brandywine/h/7`), so the host does not need a special rewrite. Vite’s `base` is `/pinfall/`, and the PWA manifest `start_url` and `scope` are the same path. A service worker at `/pinfall/sw.js` can only control `/pinfall/`.

## Deploy

**GitHub Pages (project site).** Push to `main` on a public repo named `pinfall`. `.github/workflows/pages.yml` runs the tests, builds, and deploys with GitHub Actions. In the repo settings, Pages → Build and deployment → Source must be **GitHub Actions**. The live site is `https://<user>.github.io/pinfall/`.

**Netlify or Cloudflare at a domain root.** Change `base` in `vite.config.ts` (and the manifest `start_url` / `scope`) to `'/'`, then rebuild. `netlify.toml` expects that root layout. Dragging this `dist` folder onto a root host will request assets under `/pinfall/` and the page will not load.

The deployed URL must be **HTTPS**. Geolocation does not work on a phone over plain `http://`.

## Try it on a phone

1. Open `https://<user>.github.io/pinfall/` (or any other HTTPS host that serves this build at `/pinfall/`).
2. On the phone, open that URL once while you have a connection. That installs the app shell.
3. **iPhone:** Safari → Share → **Add to Home Screen**. Open Pinfall from the icon, not from a normal tab. In Settings → Privacy & Security → Location Services, allow Safari (or the home-screen app) while using the app, and turn **Precise Location** on.
4. **Android:** Chrome → menu → **Install app** or **Add to Home screen**. Allow location when asked.
5. Pick a course. The course screen has **Map a course**, **Play a round**, and **Map**. **Map** opens a top-down satellite photo, framed close on the course. Tee, basket, and drive dots stay small until you pinch in, then they grow. Hole numbers appear once you are close enough to read them. **Round** draws one round’s drives from the tee to the landing. **Hole** frames that hole’s tee, basket, and landings; tap a dot for the date, the feet, and the strokes. The photo needs a connection. The pins and drives still show without it. On **Round done**, **Map** opens that round.
6. **Map a course** shows **HOLE 1** (or the hole you were on), **TEE**, and **BASKET**. Stand on the spot and tap it. Hold still while it counts down. A green **SAVED ✓** confirms it, then disappears. **✓ Saved (1)** stays under that button. **◀ Hole** and **Hole ▶** move between holes.
7. **Play a round** shows a huge **HOLE N** and the live distance to the basket in feet. The number appears only when the phone has a GPS fix and that basket was saved. Otherwise it stays **—** with **No location** or **No saved basket**. **I'm at the tee** and **I'm at the basket** are optional: tap one only when you are standing there. Each tap stores one GPS reading. **✓ Saved · 2 readings** confirms it. The distance uses the plain average of the shipped readings, readings on this phone, and readings other phones have uploaded. The same reading is counted once. Accuracy of 15 m or better is used. A wider reading is kept but not used for the pin. Offline, the last downloaded readings stay on the phone. Stand next to the disc and tap **Mark drive landing**. That stores where the drive landed, the feet from the tee, and the feet left. **Mark again** replaces it. Enter strokes with **+** and **−**, then **Finish hole**. The next screen is the walk to that hole’s tee: the big number is the live distance, labeled **To hole N tee**. Within about 20 ft of the tee (or the GPS accuracy, up to about 35 ft) it switches to **On tee** and the big number is the live distance to the basket. That basket number is the raw GPS reading. Walking onto the tee does not store a reading. **I'm at the tee** and **I'm at the basket** stay on every hole. **I'm at the tee** during the walk switches to **On tee** and stores the reading. **I'm at the basket** only stores a basket reading. **Mark drive landing**, the strokes, and **Finish hole** work without either tap: marking a drive or entering strokes during the walk switches to the basket and stores no tee reading. **Show distance to basket** switches without storing anything. The last hole uploads the round and opens **Round done**. To stop after one or a few holes, scroll to **End round**, then confirm **End round**. **Keep playing** leaves the round open. Tee and basket taps from that round are included. Leave the app and come back: the course button says **Resume hole N** until the round is finished. Finished rounds stay in the list.
8. **Add photo or video** is optional. The file is stored on the phone. **Remove** deletes it. If the phone is full, or the browser cannot store files, the message says so and the score stays.
9. On **Round done**, a finished round shows **✓ Uploaded**. If the phone is offline, it shows **Saved on phone, will upload when online** and sends the round when the app is open and online. **Send round** is a small backup. It opens the share sheet with one zip. Choose Google Drive and the folder **Pinfall Readings** if you want a copy. The zip has the scores, the photos, and `readings.json`. Each photo is its own file, `files/hole-1-1.jpg`, `files/hole-1-2.jpg`, and so on, even when the phone names every photo `image.jpg`. That readings file is the export `npm run merge-readings` accepts. If the browser cannot share files, the zip downloads instead.
10. **Send readings** is on the course list and on the course screen. It shares a JSON file of every saved visit and every raw fix already on the phone. If the browser cannot share files, the same JSON downloads.
11. After the first online load, mapping, play, saved pins, and scores open offline. GPS still works offline. A finished round, its tee and basket taps, mapping visits, and photos wait on the phone and upload when the app is open and online. The map still uses rounds saved on this phone. Satellite photos are loaded live from Esri and are not stored for offline use. Esri’s World Imagery layer is not licensed for offline export.

A phone cannot use your computer’s `localhost`. Location on the dev server only works in a browser on that same computer.

## My rounds

**My rounds** on a course screen shows every finished round: all of them on one map, one round's scorecard, or one hole across rounds. Each view shows its photos below. One finger scrolls the page and two fingers move the map. Signed out, it shows the rounds on this phone. **Continue with Google** adds the uploaded rounds and photos. Drive feet are measured from the averaged tee. A hole with several tees does not store which one was played, so it shows the feet recorded that day and no line.

Uploaded rounds come from the `results-feed` Supabase function. Its source is in `supabase/functions/results-feed`. It answers only one account, for Tamanend and Brandywine, and leaves out Tamanend rounds with fewer than nine scored holes. The app ignores the pins it returns. Pushing to `main` does not deploy it. A new copy needs the secrets `LISTS_ANON_KEY`, `RESULTS_ALLOWED_USER_ID` and `RESULTS_IMPORT_DEVICE_ID`, and must keep JWT verification off, because it checks the token itself.

Accounts live in the separate Lists Supabase project. Its redirect list (Authentication → URL Configuration) must include the app's address, `https://<user>.github.io/pinfall/`. The anon key in `src/lib/results-auth.ts` is public by design.

## How a pin is estimated

Each saved visit is one GPS point. On a round, **I'm at the tee** and **I'm at the basket** add a reading, and the pin is the plain average of the shipped readings plus every reading on the phone for that tee or basket. A reading with accuracy worse than 15 m is left out of the average so a bad fix cannot drag the pin. The mapping screen still keeps the longer hold-still sample.

A pin dragged on the photo is stored as ±50 m, so a GPS visit outweighs it. A stored point is left out when it is more than 8 m from the mean and more than 3× its own accuracy. Use **Basket moved** when a new visit keeps getting rejected.

Distances use the haversine formula on a sphere of radius 6,371,008.8 m. Feet are international feet (0.3048 m).

## Map tiles

Satellite imagery is [Esri World Imagery](https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer):

`Tiles © Esri — Source: Esri, Vantor, Earthstar Geographics, and the GIS User Community`

The attribution stays on the map. Leaflet’s own credit stays too.

## Send readings back

1. On the phone, map the holes, then tap **Send readings** and save the JSON (Files, AirDrop, or mail).
2. On a computer, from this repo:

```bash
npm run merge-readings -- path/to/pinfall-readings.json
```

That reads the export, dedupes by reading id against `public/data/<course>-pins.json`, and writes the combined raw readings plus a pin for each tee and basket. The pin is the plain average of readings with accuracy of 15 m or better. A visit that already has raw fixes is not averaged a second time. Run the same file again and the ids already in the bundle are skipped. A phone that already saved one of those ids counts it once.

3. Commit the updated `public/data/*-pins.json` and push to `main`. The next deploy publishes those coordinates. Tamanend already loads its published visits for live distance. A reading id that is both published and saved on the phone is counted once, and the phone’s copy is kept. New visits on the phone are included in the average. Brandywine and Tyler show a distance only after real pins are published the same way.

Photos and videos are stored in a separate IndexedDB database (`pinfall-media`). The round record keeps the file name and size, not the bytes, so a large photo is not copied into `localStorage`.

## Data

Pins, rounds, par/length edits, and settings are stored in IndexedDB (`pinfall`) and mirrored to `localStorage` (`pinfall.v1`). Photo and video bytes stay in IndexedDB (`pinfall-media`). **Data → Export JSON** downloads a version-1 backup of the small records. Import replaces what is on the phone. Erase clears saved data and leaves the three courses in place. The published Tamanend pins come back with the app.
