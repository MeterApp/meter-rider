// App Store Connect for a fleet's listing: read what the editable version holds, plan the changes the store kit
// asks for, describe them, and apply them. Planning is pure; only readState and applyPlan talk to Apple, through
// an `api(path, { method, body })` function so tests can stand in for it.
//
// Auth is the App Store Connect API key the white-label build lane already uses: ASC_KEY_ID, ASC_ISSUER_ID and
// one of ASC_PRIVATE_KEY_PATH, ASC_PRIVATE_KEY_B64 or ASC_PRIVATE_KEY. The key needs App Manager or Admin.
import { createHash, createPrivateKey, sign } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { basename } from 'node:path'

const API = 'https://api.appstoreconnect.apple.com'

// render.mjs devices → App Store Connect display types. The 6.9" art fills the 6.7" slot, which Apple now uses
// for every large iPhone and scales down for smaller ones.
export const DISPLAY_TYPES = {
  'iphone-6.9': 'APP_IPHONE_67',
  'iphone-6.5': 'APP_IPHONE_65',
  'ipad-13': 'APP_IPAD_PRO_3GEN_129',
}

// States in which Apple lets the listing be edited.
const EDITABLE = new Set([
  'PREPARE_FOR_SUBMISSION',
  'DEVELOPER_REJECTED',
  'REJECTED',
  'METADATA_REJECTED',
  'INVALID_BINARY',
  'READY_FOR_REVIEW',
])

const md5 = (bytes) => createHash('md5').update(bytes).digest('hex')
const sleep = (ms) => new Promise((done) => setTimeout(done, ms))
const ref = (type, id) => ({ data: { type, id } })

/** The API key from the environment, or null when any part is missing. */
export function credentials(env = process.env) {
  const keyId = env.ASC_KEY_ID
  const issuerId = env.ASC_ISSUER_ID
  let privateKey = null
  if (env.ASC_PRIVATE_KEY_B64)
    privateKey = Buffer.from(env.ASC_PRIVATE_KEY_B64, 'base64').toString()
  else if (env.ASC_PRIVATE_KEY) privateKey = env.ASC_PRIVATE_KEY.replace(/\\n/g, '\n')
  else if (env.ASC_PRIVATE_KEY_PATH && existsSync(env.ASC_PRIVATE_KEY_PATH))
    privateKey = readFileSync(env.ASC_PRIVATE_KEY_PATH, 'utf8')
  return keyId && issuerId && privateKey ? { keyId, issuerId, privateKey } : null
}

const b64url = (input) => Buffer.from(input).toString('base64url')

/** An ES256 token for the App Store Connect API. Apple refuses ones that live longer than 20 minutes. */
export function signToken({ keyId, issuerId, privateKey }, now = Math.floor(Date.now() / 1000)) {
  const head = b64url(JSON.stringify({ alg: 'ES256', kid: keyId, typ: 'JWT' }))
  const body = b64url(
    JSON.stringify({ iss: issuerId, iat: now, exp: now + 15 * 60, aud: 'appstoreconnect-v1' }),
  )
  const signature = sign('sha256', Buffer.from(`${head}.${body}`), {
    key: createPrivateKey(privateKey),
    dsaEncoding: 'ieee-p1363',
  })
  return `${head}.${body}.${b64url(signature)}`
}

/**
 * A client that signs each request (uploads can outlast a token) and retries timeouts and 5xx answers, except
 * for POST, where a retry could create a duplicate.
 */
export function ascClient(creds, { fetch = globalThis.fetch } = {}) {
  return async function api(path, { method = 'GET', body } = {}) {
    for (let attempt = 1; ; attempt++) {
      let response
      try {
        response = await fetch(API + path, {
          method,
          headers: {
            Authorization: `Bearer ${signToken(creds)}`,
            ...(body ? { 'Content-Type': 'application/json' } : {}),
          },
          body: body ? JSON.stringify(body) : undefined,
          signal: AbortSignal.timeout(60_000),
        })
      } catch (error) {
        if (method === 'POST' || attempt >= 4) throw error
        await sleep(3_000 * attempt)
        continue
      }
      if (response.status >= 500 && method !== 'POST' && attempt < 4) {
        await sleep(3_000 * attempt)
        continue
      }
      const text = await response.text()
      const json = text ? JSON.parse(text) : null
      if (!response.ok) {
        const detail = (json?.errors ?? [])
          .map((e) => [e.title, e.detail].filter(Boolean).join(': '))
          .join('; ')
        throw Error(`${method} ${path} → ${response.status}${detail ? `: ${detail}` : ''}`)
      }
      return json
    }
  }
}

const stateOf = (attributes) =>
  attributes.state ?? attributes.appVersionState ?? attributes.appStoreState

/**
 * What App Store Connect holds for the app now: its primary locale, the editable app info (name, subtitle,
 * privacy URL, categories) and the editable version with its localizations and screenshot sets. Reads only.
 */
export async function readState(api, appId, { devices }) {
  const app = (await api(`/v1/apps/${appId}`)).data
  const infos = (await api(`/v1/apps/${appId}/appInfos?limit=10`)).data
  const info = infos.find((i) => EDITABLE.has(stateOf(i.attributes)))
  if (!info)
    throw Error(
      `App ${appId} has no app info open for editing (${infos.map((i) => stateOf(i.attributes)).join(', ')}). Start a new version in App Store Connect first.`,
    )
  const infoLocs = (await api(`/v1/appInfos/${info.id}/appInfoLocalizations?limit=200`)).data
  const category = async (which) =>
    (await api(`/v1/appInfos/${info.id}/relationships/${which}`)).data?.id ?? null

  const versions = (await api(`/v1/apps/${appId}/appStoreVersions?filter[platform]=IOS&limit=200`))
    .data
  const editable = versions.find((v) => EDITABLE.has(stateOf(v.attributes)))
  let version = null
  if (editable) {
    const locs = (
      await api(`/v1/appStoreVersions/${editable.id}/appStoreVersionLocalizations?limit=200`)
    ).data
    const types = new Set(devices.map((d) => DISPLAY_TYPES[d]))
    const localizations = {}
    for (const loc of locs) {
      const sets = {}
      const found = (
        await api(`/v1/appStoreVersionLocalizations/${loc.id}/appScreenshotSets?limit=50`)
      ).data
      for (const set of found) {
        const type = set.attributes.screenshotDisplayType
        if (!types.has(type)) continue
        const shots = (await api(`/v1/appScreenshotSets/${set.id}/appScreenshots?limit=50`)).data
        sets[type] = { id: set.id, checksums: shots.map((s) => s.attributes.sourceFileChecksum) }
      }
      localizations[loc.attributes.locale] = { id: loc.id, ...loc.attributes, sets }
    }
    version = {
      id: editable.id,
      versionString: editable.attributes.versionString,
      state: stateOf(editable.attributes),
      // Apple refuses "What's New" until the app has had a version on the store.
      first: versions.every((v) => v.id === editable.id),
      localizations,
    }
  }
  return {
    appId,
    name: app.attributes.name,
    primaryLocale: app.attributes.primaryLocale,
    appInfo: {
      id: info.id,
      primaryCategory: await category('primaryCategory'),
      secondaryCategory: await category('secondaryCategory'),
      localizations: Object.fromEntries(
        infoLocs.map((l) => [l.attributes.locale, { id: l.id, ...l.attributes }]),
      ),
    },
    version,
  }
}

/** The fields that differ from what is there; all of them when nothing is. */
function diff(want, have) {
  const changed = {}
  for (const [key, value] of Object.entries(want))
    if (value != null && (have?.[key] ?? '') !== value) changed[key] = value
  return changed
}

function fieldOp(type, locale, wanted, have, known) {
  const want = Object.fromEntries(Object.entries(wanted).filter(([, v]) => v != null))
  if (!known) return { type, locale, action: 'set', fields: want }
  const fields = diff(want, have)
  const action = !have ? 'create' : Object.keys(fields).length ? 'update' : 'same'
  return { type, locale, action, fields: have ? fields : want, id: have?.id }
}

/**
 * Every change the kit asks of App Store Connect, in the order to apply it. `state` is readState's answer, or
 * null to plan without reading Apple (every field then shows as "set"). `shots[code][device]` lists the rendered
 * PNGs of a screenshot language as { file, checksum }. A locale that shows the primary locale's screenshots gets
 * none of its own, so Apple falls back to the primary ones; a set left there from before is removed.
 */
export function planAsc({ kit, locales, shots, devices, state = null }) {
  const known = Boolean(state)
  const ops = []
  const version = state?.version
  if (known && !version)
    throw Error(
      `App ${state.appId} has no iOS version open for editing. Add one in App Store Connect first.`,
    )

  const cats = {
    primaryCategory: kit.ios.primary_category,
    secondaryCategory: kit.ios.secondary_category,
  }
  const catChanges = known ? diff(cats, state.appInfo) : cats
  ops.push({
    type: 'categories',
    action: Object.keys(catChanges).length ? (known ? 'update' : 'set') : 'same',
    fields: catChanges,
  })

  const primary = state?.primaryLocale ?? 'en-US'
  const primaryPlan = locales.find((l) => l.locale === primary)
  for (const { locale, screenshots, screenshotsAsc } of locales) {
    const l = kit.ios.localizations[locale]
    ops.push(
      fieldOp(
        'info',
        locale,
        { name: l.name, subtitle: l.subtitle, privacyPolicyUrl: kit.links.privacy_policy },
        state?.appInfo.localizations[locale],
        known,
      ),
    )
    const versionFields = {
      description: l.description,
      keywords: l.keywords,
      promotionalText: l.promotional_text,
      whatsNew: version?.first ? null : l.whats_new,
      supportUrl: kit.links.website,
      marketingUrl: kit.links.website,
    }
    const haveVersion = version?.localizations[locale]
    ops.push(fieldOp('version', locale, versionFields, haveVersion, known))

    const inherits =
      primaryPlan && locale !== primary && primaryPlan.screenshotsAsc === screenshotsAsc
    for (const device of devices) {
      const displayType = DISPLAY_TYPES[device]
      const set = haveVersion?.sets?.[displayType]
      const base = { type: 'screenshots', locale, device, displayType, from: screenshotsAsc }
      if (inherits) {
        ops.push({ ...base, action: set ? 'clear' : 'inherit', setId: set?.id, from: primary })
        continue
      }
      const files = shots[screenshots]?.[device] ?? []
      if (!files.length) throw Error(`No ${device} screenshots rendered for ${screenshotsAsc}.`)
      const same =
        set &&
        set.checksums.length === files.length &&
        set.checksums.every((c, i) => c === files[i].checksum)
      ops.push({
        ...base,
        action: same ? 'same' : set ? 'replace' : 'upload',
        setId: set?.id,
        files,
      })
    }
  }
  return ops
}

/** The plan as lines a person reads before anything is sent. */
export function describePlan(ops, { state, appId }) {
  const lines = []
  if (state)
    lines.push(
      `App Store Connect: ${state.name} (app ${state.appId}), ${state.version ? `version ${state.version.versionString} (${state.version.state})` : 'no editable version'}, primary locale ${state.primaryLocale}`,
    )
  else
    lines.push(
      `App Store Connect${appId ? ` app ${appId}` : ''}: not read (${appId ? 'no API key in the environment' : 'no app ID'}); showing everything the kit sets`,
    )
  const pad = (s, n) => s.padEnd(n)
  for (const op of ops) {
    if (op.type === 'categories')
      lines.push(
        `  ${pad('', 8)}${pad('categories', 16)}${op.action === 'same' ? 'unchanged' : `${op.action} ${Object.values(op.fields).join(' / ')}`}`,
      )
    else if (op.type === 'info' || op.type === 'version') {
      const what = op.type === 'info' ? 'name, subtitle' : 'listing'
      const detail =
        op.action === 'same' ? 'unchanged' : `${op.action} ${Object.keys(op.fields).join(', ')}`
      lines.push(`  ${pad(op.locale, 8)}${pad(what, 16)}${detail}`)
    } else {
      const head = `  ${pad(op.locale, 8)}${pad(op.device, 16)}`
      if (op.action === 'inherit') lines.push(`${head}shows ${op.from} screenshots`)
      else if (op.action === 'clear')
        lines.push(`${head}remove its own set to show ${op.from} screenshots`)
      else if (op.action === 'same')
        lines.push(`${head}unchanged, ${op.files.length} ${op.from} screenshots`)
      else
        lines.push(
          `${head}${op.action} with ${op.files.length} ${op.from} screenshots (${op.files.map((f) => basename(f.file, '.png').slice(0, 2)).join(' ')})`,
        )
    }
  }
  return lines
}

async function uploadScreenshot(api, setId, file, fetchImpl) {
  const bytes = readFileSync(file)
  const created = (
    await api('/v1/appScreenshots', {
      method: 'POST',
      body: {
        data: {
          type: 'appScreenshots',
          attributes: { fileName: basename(file), fileSize: bytes.length },
          relationships: { appScreenshotSet: ref('appScreenshotSets', setId) },
        },
      },
    })
  ).data
  for (const op of created.attributes.uploadOperations) {
    const response = await fetchImpl(op.url, {
      method: op.method,
      headers: Object.fromEntries(op.requestHeaders.map(({ name, value }) => [name, value])),
      body: bytes.subarray(op.offset, op.offset + op.length),
    })
    if (!response.ok) throw Error(`Upload of ${basename(file)} failed: ${response.status}`)
  }
  await api(`/v1/appScreenshots/${created.id}`, {
    method: 'PATCH',
    body: {
      data: {
        type: 'appScreenshots',
        id: created.id,
        attributes: { uploaded: true, sourceFileChecksum: md5(bytes) },
      },
    },
  })
  return created.id
}

async function waitForScreenshots(api, ids) {
  for (let i = 0; i < 180; i++) {
    const states = await Promise.all(
      ids.map(
        async (id) => (await api(`/v1/appScreenshots/${id}`)).data.attributes.assetDeliveryState,
      ),
    )
    const failed = states.find((s) => s?.state === 'FAILED')
    if (failed)
      throw Error(`Apple could not process a screenshot: ${JSON.stringify(failed.errors)}`)
    if (states.every((s) => s?.state === 'COMPLETE')) return
    await sleep(5_000)
  }
  throw Error('Screenshots were still processing after 15 minutes.')
}

/** Applies a plan from planAsc to App Store Connect. Logs each step. */
export async function applyPlan(
  api,
  ops,
  { state, appId, log = console.log, fetch = globalThis.fetch },
) {
  const versionId = state.version.id
  const versionLocs = Object.fromEntries(
    Object.entries(state.version?.localizations ?? {}).map(([l, v]) => [l, v.id]),
  )
  for (const op of ops) {
    if (op.action === 'same' || op.action === 'inherit') continue
    if (op.type === 'categories') {
      const relationships = Object.fromEntries(
        Object.entries(op.fields).map(([k, id]) => [k, ref('appCategories', id)]),
      )
      await api(`/v1/appInfos/${state.appInfo.id}`, {
        method: 'PATCH',
        body: { data: { type: 'appInfos', id: state.appInfo.id, relationships } },
      })
      log(`categories ${Object.values(op.fields).join(' / ')}`)
    } else if (op.type === 'info' || op.type === 'version') {
      const type = op.type === 'info' ? 'appInfoLocalizations' : 'appStoreVersionLocalizations'
      if (op.action === 'update') {
        await api(`/v1/${type}/${op.id}`, {
          method: 'PATCH',
          body: { data: { type, id: op.id, attributes: op.fields } },
        })
      } else {
        const relationships =
          op.type === 'info'
            ? { appInfo: ref('appInfos', state.appInfo.id) }
            : { appStoreVersion: ref('appStoreVersions', versionId) }
        const created = await api(`/v1/${type}`, {
          method: 'POST',
          body: { data: { type, attributes: { locale: op.locale, ...op.fields }, relationships } },
        })
        if (op.type === 'version') versionLocs[op.locale] = created.data.id
      }
      log(`${op.locale} ${op.type === 'info' ? 'name, subtitle' : 'listing'} ${op.action}d`)
    } else if (op.type === 'screenshots') {
      // Replace the whole set so a rerun never mixes old and new slides.
      if (op.setId) await api(`/v1/appScreenshotSets/${op.setId}`, { method: 'DELETE' })
      if (op.action === 'clear') {
        log(`${op.locale} ${op.device} removed; shows ${op.from} screenshots`)
        continue
      }
      const locId = versionLocs[op.locale]
      if (!locId) throw Error(`${op.locale} has no version localization to hold screenshots.`)
      const set = (
        await api('/v1/appScreenshotSets', {
          method: 'POST',
          body: {
            data: {
              type: 'appScreenshotSets',
              attributes: { screenshotDisplayType: op.displayType },
              relationships: {
                appStoreVersionLocalization: ref('appStoreVersionLocalizations', locId),
              },
            },
          },
        })
      ).data
      const ids = []
      for (const { file } of op.files) ids.push(await uploadScreenshot(api, set.id, file, fetch))
      await waitForScreenshots(api, ids)
      // Apple keeps upload order loosely; set it outright.
      await api(`/v1/appScreenshotSets/${set.id}/relationships/appScreenshots`, {
        method: 'PATCH',
        body: { data: ids.map((id) => ({ type: 'appScreenshots', id })) },
      })
      log(`${op.locale} ${op.device} ${ids.length} ${op.from} screenshots`)
    }
  }
}

export { md5 }
