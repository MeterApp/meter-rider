#!/usr/bin/env node
// A fleet's App Store listing and screenshots from Meter's store kit, in one command. Dry run by default.
//
//   npm run store -- rider_pk_…                       # fetch the kit, render, write metadata, show the ASC plan
//   npm run store -- rider_pk_… --upload              # …and write it to App Store Connect
//   npm run store -- --kit store-kit.json             # a kit downloaded from the fleet dashboard
//
// Options: --api (default https://www.meterapp.co), --out, --overrides fleet-overrides.json, --locales en-US,es-MX,
// --devices iphone-6.9[,ipad-13], --app-id, --skip-render (reuse PNGs in --out), --offline (do not read ASC).
//
// The App Store Connect app comes from --app-id or the white-label lane's
// ~/.skillhook/fleet-rider/<fleet_id>/ios/release.json (FLEET_RIDER_HOME overrides the folder). The API key comes
// from ASC_KEY_ID, ASC_ISSUER_ID and ASC_PRIVATE_KEY_PATH (or _B64), as the lane's build.sh uses it.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import {
  applyPlan,
  ascClient,
  credentials,
  describePlan,
  DISPLAY_TYPES,
  md5,
  planAsc,
  readState,
} from './src/asc.mjs'
import { DEVICES, LOCALES } from './src/locales.mjs'
import {
  checkKit,
  fleetFromKit,
  KIT_KEY,
  localePlan,
  metadataFiles,
  renderLocales,
} from './src/store-kit.mjs'

const ROOT = dirname(fileURLToPath(import.meta.url))
const USAGE =
  'Usage: npm run store -- rider_pk_… [--upload]   or   npm run store -- --kit store-kit.json'

/** The kit from a file (as downloaded, with or without the { success, kit } envelope) or from Meter. */
export async function loadKit({ key, file, api, fetch }) {
  if (file) {
    const json = JSON.parse(readFileSync(file, 'utf8'))
    return checkKit(json.kit ?? json)
  }
  if (!KIT_KEY.test(key ?? '')) throw Error(USAGE)
  const url = `${api.replace(/\/$/, '')}/api/rider/fleets/${key}/store-kit`
  const response = await fetch(url, { signal: AbortSignal.timeout(30_000) })
  const json = await response.json().catch(() => null)
  if (!response.ok || !json?.success)
    throw Error(
      `Meter answered ${response.status} for the store kit: ${json?.error?.message ?? 'no details'}. Check the key on the fleet's Rider app page.`,
    )
  return checkKit(json.kit)
}

/** The App Store Connect app ID the white-label lane recorded for the fleet, if any. */
export function laneAppId(fleetId, env) {
  const home = env.FLEET_RIDER_HOME ?? join(homedir(), '.skillhook/fleet-rider')
  const file = join(home, fleetId, 'ios/release.json')
  if (!existsSync(file)) return null
  return JSON.parse(readFileSync(file, 'utf8')).asc_app_id ?? null
}

function writeFiles(dir, files) {
  for (const { path, text } of files) {
    const full = join(dir, path)
    mkdirSync(dirname(full), { recursive: true })
    writeFileSync(full, text.endsWith('\n') ? text : text + '\n')
  }
}

/** PNGs per screenshot language and device, in slide order, with the checksum Apple keeps. */
function collectShots(dir, codes, devices) {
  const shots = {}
  for (const code of codes)
    for (const device of devices) {
      const folder = join(dir, device, LOCALES[code].asc)
      const files = existsSync(folder)
        ? readdirSync(folder)
            .filter((f) => f.endsWith('.png'))
            .sort()
        : []
      ;(shots[code] ??= {})[device] = files.map((f) => {
        const file = join(folder, f)
        return { file, checksum: md5(readFileSync(file)) }
      })
    }
  return shots
}

function defaultRender({ fleetFile, codes, devices, out }) {
  execFileSync(
    process.execPath,
    [
      join(ROOT, 'render.mjs'),
      '--fleet',
      fleetFile,
      '--locales',
      codes.join(','),
      '--devices',
      devices.join(','),
      '--out',
      out,
    ],
    { stdio: 'inherit' },
  )
}

export async function run({
  argv = process.argv.slice(2),
  env = process.env,
  fetch = globalThis.fetch,
  log = console.log,
  render = defaultRender,
} = {}) {
  const { values: args, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      kit: { type: 'string' },
      api: { type: 'string', default: 'https://www.meterapp.co' },
      out: { type: 'string' },
      overrides: { type: 'string' },
      locales: { type: 'string' },
      devices: { type: 'string', default: 'iphone-6.9' },
      'app-id': { type: 'string' },
      'skip-render': { type: 'boolean', default: false },
      offline: { type: 'boolean', default: false },
      upload: { type: 'boolean', default: false },
    },
  })
  const devices = args.devices.split(',')
  for (const d of devices)
    if (!DEVICES[d] || !DISPLAY_TYPES[d])
      throw Error(`Unknown device ${d}. Known: ${Object.keys(DISPLAY_TYPES).join(', ')}`)

  const kit = await loadKit({ key: positionals[0], file: args.kit, api: args.api, fetch })
  const out = resolve(args.out ?? join(ROOT, 'out/store', kit.fleet_id))
  mkdirSync(out, { recursive: true })
  const overrides = args.overrides ? JSON.parse(readFileSync(args.overrides, 'utf8')) : {}
  const { fleet, warnings } = fleetFromKit(kit, overrides)
  const fleetFile = join(out, 'fleet.json')
  writeFileSync(join(out, 'store-kit.json'), JSON.stringify(kit, null, 2) + '\n')
  writeFileSync(fleetFile, JSON.stringify(fleet, null, 2) + '\n')
  const metadata = metadataFiles(kit)
  writeFiles(join(out, 'metadata'), metadata)
  log(`${kit.fleet.name}: kit for fleet ${kit.fleet_id}`)
  if (kit.issues.length) log(`Kit issues: ${kit.issues.join(', ')}`)
  for (const w of warnings) log(`Note: ${w}`)
  log(
    `Wrote ${fleetFile} and ${metadata.length} metadata files under ${join(out, 'metadata')} (App Store: ${Object.keys(kit.ios.localizations).length} locales, Google Play: ${Object.keys(kit.android.listings).length})`,
  )

  const locales = localePlan(kit, args.locales?.split(','))
  const codes = renderLocales(locales)
  const shotsDir = join(out, 'screenshots')
  if (!args['skip-render']) render({ fleetFile, codes, devices, out: shotsDir })
  const shots = collectShots(shotsDir, codes, devices)

  const appId = args['app-id'] ?? laneAppId(kit.fleet_id, env)
  const creds = credentials(env)
  let state = null
  if (!args.offline && appId && creds)
    state = await readState(ascClient(creds, { fetch }), appId, { devices })
  if (args.upload && !state)
    throw Error(
      args.offline
        ? '--upload needs App Store Connect; drop --offline.'
        : !appId
          ? `No App Store Connect app for fleet ${kit.fleet_id}: pass --app-id.`
          : 'No App Store Connect API key: set ASC_KEY_ID, ASC_ISSUER_ID and ASC_PRIVATE_KEY_PATH.',
    )
  const ops = planAsc({ kit, locales, shots, devices, state })
  log('')
  for (const line of describePlan(ops, { state, appId })) log(line)
  log('')
  log(
    `Google Play: listings written to ${join(out, 'metadata/android')} in fastlane supply's layout; uploading them is not automated yet.`,
  )
  if (!args.upload) {
    log('Dry run: nothing was sent to App Store Connect. Add --upload to write the plan above.')
    return { kit, fleet, ops, state, out }
  }
  await applyPlan(ascClient(creds, { fetch }), ops, { state, appId, log, fetch })
  log(
    `Done. Review the listing in App Store Connect before submitting it: https://appstoreconnect.apple.com/apps/${appId}/distribution`,
  )
  return { kit, fleet, ops, state, out }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  run().catch((e) => {
    console.error(e.message)
    process.exit(1)
  })
