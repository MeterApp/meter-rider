#!/usr/bin/env node
// Renders a fleet's App Store screenshots with headless Chrome. No dependencies.
//
//   node marketing/render.mjs                                  # sample fleet, every language and device
//   node marketing/render.mjs --fleet path/to/fleet.json       # your fleet
//   node marketing/render.mjs --locales en,ar --devices iphone-6.9 --slides 01,03
//   node marketing/render.mjs --html                           # pages only, no Chrome (to open in a browser)
//   CHROME_BIN=/path/to/chrome node marketing/render.mjs
//
// Output: out/<fleet>/<device>/<App Store locale>/NN-id.png, and out/<fleet>/index.html to review them.
// Text that does not fit after stepping down fails the run with its language and slide.
import { execFile } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { availableParallelism, tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { parseArgs, promisify } from 'node:util'
import { checkStrings, composeSlide, context, SLIDES } from './src/compose.mjs'
import { DEVICES, LOCALES, resolveLocale } from './src/locales.mjs'

const run = promisify(execFile)
const ROOT = dirname(fileURLToPath(import.meta.url))
const read = (p) => readFileSync(p, 'utf8')

export const loadCss = () =>
  read(join(ROOT, 'src/store.css')) + '\n' + read(join(ROOT, 'src/phone.css'))
export const loadStrings = (code) => {
  const en = JSON.parse(read(join(ROOT, 'translations/en.json')))
  const file = join(ROOT, `translations/${code}.json`)
  if (code !== 'en' && !existsSync(file)) throw Error(`No translations for ${code}`)
  return checkStrings(en, code === 'en' ? en : JSON.parse(read(file)), code)
}

/** Reads a fleet file and resolves its image paths against it. Only local files and https URLs are allowed. */
export function loadFleet(path) {
  const fleet = JSON.parse(read(path))
  for (const key of ['name', 'color', 'city', 'rides', 'drivers', 'story'])
    if (fleet[key] == null) throw Error(`${path}: missing "${key}"`)
  if (!fleet.rides.length) throw Error(`${path}: list at least one ride option`)
  if (!fleet.drivers.length) throw Error(`${path}: name at least one driver`)
  for (const v of fleet.vehicles ?? [])
    if (!v.make || !v.model) throw Error(`${path}: every vehicle needs a make and model`)
  const asset = (p) => {
    if (/^https:\/\//.test(p)) return p
    if (/^[a-z]+:/i.test(p))
      throw Error(`${path}: images must be local files or https URLs, not ${p}`)
    const file = resolve(dirname(path), p)
    if (!existsSync(file)) throw Error(`${path}: no file ${p}`)
    return pathToFileURL(file).href
  }
  return { fleet, asset }
}

function chrome() {
  const found = [
    process.env.CHROME_BIN,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
  ].find((p) => p && existsSync(p))
  if (!found) throw Error('No Chrome found. Set CHROME_BIN.')
  return found
}

// Each Chrome gets its own profile, removed afterwards; a hung or crashed one is retried twice.
async function chromeRun(bin, device, extra) {
  for (let attempt = 1; ; attempt++) {
    const profile = mkdtempSync(join(tmpdir(), 'rider-marketing-'))
    try {
      return await run(
        bin,
        [
          '--headless=new',
          '--disable-gpu',
          '--hide-scrollbars',
          '--force-device-scale-factor=1',
          '--no-first-run',
          '--allow-file-access-from-files',
          `--window-size=${device.width},${device.height}`,
          `--user-data-dir=${profile}`,
          ...extra,
        ],
        { maxBuffer: 64 << 20, timeout: 60_000 },
      )
    } catch (error) {
      if (attempt >= 3) throw error
    } finally {
      rmSync(profile, { recursive: true, force: true })
    }
  }
}

function gallery(fleet, pages) {
  const byLocale = Object.groupBy(pages, (p) => p.code)
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>${esc(fleet.name)} screenshots</title>
<style>body{margin:0;padding:24px;background:#111;color:#fff;font:15px -apple-system,system-ui,sans-serif}h2{font-size:17px;margin:28px 0 12px}
.row{display:flex;gap:16px;overflow-x:auto;padding-bottom:12px}a{flex:none;display:block;width:240px;aspect-ratio:1320/2868;border-radius:18px;overflow:hidden;background:#000}
img,iframe{width:1320px;height:2868px;border:0;transform:scale(${240 / 1320});transform-origin:0 0;pointer-events:none}</style></head><body>
<h1>${esc(fleet.name)}</h1>
${Object.entries(byLocale)
  .map(
    ([code, list]) =>
      `<h2>${esc(LOCALES[code].name)} · ${esc(LOCALES[code].asc)}</h2><div class="row">${list
        .map(
          (p) =>
            `<a href="${esc(p.href)}">${p.png ? `<img src="${esc(p.png)}" alt="${esc(p.id)}">` : `<iframe src="${esc(p.href)}" loading="lazy" title="${esc(p.id)}"></iframe>`}</a>`,
        )
        .join('')}</div>`,
  )
  .join('\n')}
</body></html>`
}

async function main() {
  const { values: args } = parseArgs({
    options: {
      fleet: { type: 'string', default: join(ROOT, 'fleets/harbor-cars.json') },
      locales: { type: 'string' },
      devices: { type: 'string', default: Object.keys(DEVICES).join(',') },
      slides: { type: 'string' },
      out: { type: 'string' },
      html: { type: 'boolean', default: false },
    },
  })
  const fleetPath = resolve(args.fleet)
  const { fleet, asset } = loadFleet(fleetPath)
  const out = resolve(args.out ?? join(ROOT, 'out', basename(fleetPath, '.json')))
  const codes = args.locales ? args.locales.split(',').map(resolveLocale) : Object.keys(LOCALES)
  const devices = args.devices.split(',').map((d) => {
    if (!DEVICES[d]) throw Error(`Unknown device ${d}. Known: ${Object.keys(DEVICES).join(', ')}`)
    return [d, DEVICES[d]]
  })
  const slides = SLIDES.filter(
    (s) =>
      !args.slides || args.slides.split(',').some((w) => s.id === w || s.id.startsWith(`${w}-`)),
  )
  if (!slides.length) throw Error('No slides matched')
  const css = loadCss()
  const bundles = codes.map((code) => ({ code, strings: loadStrings(code) }))

  const bin = args.html ? null : chrome()
  const jobs = []
  const pages = []
  const problems = []
  for (const { code, strings } of bundles) {
    const ctx = context({ fleet, strings, code, asset })
    const { asc } = LOCALES[code]
    devices.forEach(([deviceId, device], i) => {
      for (const slide of slides) {
        const dir = join(out, deviceId, asc)
        mkdirSync(dir, { recursive: true })
        const html = join(dir, `${slide.id}.html`)
        const png = join(dir, `${slide.id}.png`)
        writeFileSync(html, composeSlide({ slide, ctx, device, css }))
        if (i === 0)
          pages.push({
            code,
            id: slide.id,
            href: (args.html ? html : png).slice(out.length + 1),
            png: args.html ? null : png.slice(out.length + 1),
          })
        if (args.html) continue
        jobs.push(async () => {
          // The layout only changes with the canvas shape, so check fit once per shape.
          if (i === 0 || device.fit !== devices[0][1].fit) {
            const { stdout } = await chromeRun(bin, device, [
              '--dump-dom',
              pathToFileURL(html).href,
            ])
            const found = stdout.match(
              /<script type="application\/json" id="fit">([\s\S]*?)<\/script>/,
            )
            if (!found) throw Error(`${html}: the fit check did not run`)
            for (const p of JSON.parse(found[1]))
              problems.push(`${asc} ${slide.id} ${deviceId}: ${p}`)
          }
          await chromeRun(bin, device, [`--screenshot=${png}`, pathToFileURL(html).href])
          const header = readFileSync(png).subarray(16, 24)
          if (header.readUInt32BE(0) !== device.width || header.readUInt32BE(4) !== device.height)
            throw Error(`${png} has the wrong size`)
          rmSync(html)
          console.log(`${asc.padEnd(6)} ${deviceId.padEnd(11)} ${slide.id}`)
        })
      }
    })
  }
  let next = 0
  await Promise.all(
    Array.from({ length: Math.max(2, Math.floor(availableParallelism() / 2)) }, async () => {
      while (next < jobs.length) await jobs[next++]()
    }),
  )
  writeFileSync(join(out, 'index.html'), gallery(fleet, pages))
  console.log(
    `\n${args.html ? pages.length + ' pages' : jobs.length + ' screenshots'} for ${fleet.name} in ${out}\nReview: ${join(out, 'index.html')}`,
  )
  if (problems.length) {
    console.error(`\nText that does not fit:\n${problems.map((p) => '  ' + p).join('\n')}`)
    process.exit(1)
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  main().catch((e) => {
    console.error(e.message)
    process.exit(1)
  })
