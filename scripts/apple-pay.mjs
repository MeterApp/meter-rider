// Release machine only. Reuse the store listing's short-lived App Store Connect client.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { ascClient, credentials } from '../marketing/src/asc.mjs'

const ref = (type, id) => ({ data: { type, id } })

export async function provision(api, { identifier, merchantId }, { apply = false, csr } = {}) {
  if (
    !/^[a-z][a-z0-9]*(\.[a-z][a-z0-9]*){2,}$/.test(identifier) ||
    !/^merchant(\.[A-Za-z0-9-]+)+$/.test(merchantId)
  )
    throw Error('Configure this build with --id and --merchant first.')
  if (
    csr !== undefined &&
    !/^-----BEGIN (?:NEW )?CERTIFICATE REQUEST-----[A-Za-z0-9+/=\r\n]+-----END (?:NEW )?CERTIFICATE REQUEST-----\s*$/.test(
      csr,
    )
  )
    throw Error('Expected one PEM certificate signing request from Stripe.')
  const bundles = await api('/v1/bundleIds?filter[identifier]=' + identifier)
  const bundle = bundles.data.find(
    ({ attributes }) =>
      attributes.identifier === identifier && ['IOS', 'UNIVERSAL'].includes(attributes.platform),
  )
  if (!bundle) throw Error('Register the exact iOS bundle ID in the fleet’s Apple team first.')
  const capabilities = await api('/v1/bundleIds/' + bundle.id + '/bundleIdCapabilities')
  const enabled = capabilities.data.some((c) => c.attributes.capabilityType === 'APPLE_PAY')
  const merchants = await api('/v1/merchantIds?filter[identifier]=' + merchantId)
  let merchant = merchants.data.find((m) => m.attributes.identifier === merchantId)
  const certificates = merchant
    ? // Apple rejects a certificateType filter on this list, so pick them out here.
      (await api('/v1/merchantIds/' + merchant.id + '/certificates')).data.filter(
        (c) => c.attributes.certificateType === 'APPLE_PAY',
      )
    : []
  const actions = []
  const create = async (type, attributes, relationships) =>
    (
      await api('/v1/' + type, {
        method: 'POST',
        body: { data: { type, attributes, relationships } },
      })
    ).data
  if (!merchant) {
    actions.push('Register ' + merchantId)
    if (apply) merchant = await create('merchantIds', { identifier: merchantId, name: identifier })
  }
  if (!enabled) {
    actions.push('Enable Apple Pay for ' + identifier)
    if (apply)
      await create(
        'bundleIdCapabilities',
        { capabilityType: 'APPLE_PAY' },
        {
          bundleId: ref('bundleIds', bundle.id),
        },
      )
  }
  let certificate
  if (certificates.length) {
    for (const { attributes } of certificates)
      actions.push(
        'Existing certificate expires ' +
          attributes.expirationDate +
          '. Verify it in Stripe. No replacement requested.',
      )
  } else if (csr) {
    actions.push('Issue one Apple Pay processing certificate for ' + merchantId)
    if (apply) {
      const issued = await create(
        'certificates',
        { certificateType: 'APPLE_PAY', csrContent: csr },
        {
          merchantId: ref('merchantIds', merchant.id),
        },
      )
      certificate = Buffer.from(issued.attributes.certificateContent, 'base64')
      if (!certificate.length) throw Error('Download the issued certificate from Apple.')
    }
  } else actions.push('Supply a fresh Stripe CSR to issue the first processing certificate.')
  return { actions, certificate }
}

async function main() {
  const { values } = parseArgs({
    options: {
      apply: { type: 'boolean' },
      csr: { type: 'string' },
      out: { type: 'string' },
    },
  })
  if (!existsSync('rider.json')) throw Error('Run configure with --id and --merchant first.')
  const app = JSON.parse(readFileSync('rider.json', 'utf8'))
  const creds = credentials()
  if (!creds)
    throw Error('Set ASC_KEY_ID, ASC_ISSUER_ID and ASC_PRIVATE_KEY_PATH on the release machine.')
  if (values.out && (!values.csr || !values.out.endsWith('.cer') || existsSync(values.out)))
    throw Error('Pass --csr and an unused .cer output path.')
  if (values.apply && values.csr && !values.out)
    throw Error('Provide --out for the Apple certificate.')
  const { actions, certificate } = await provision(ascClient(creds), app, {
    apply: values.apply,
    csr: values.csr === undefined ? undefined : readFileSync(values.csr, 'utf8'),
  })
  console.log(values.apply ? 'Apple Pay setup' : 'Preview only', app.identifier, app.merchantId)
  for (const action of actions) console.log('-', action)
  if (certificate) {
    writeFileSync(values.out, certificate, { flag: 'wx', mode: 0o600 })
    console.log('Upload the .cer file to the Stripe account that supplied the CSR.')
  }
  console.log(
    'Verify the merchant association in Apple Developer and refresh signing profiles before building.',
  )
}

if (import.meta.main)
  main().catch((error) => {
    console.error(error.message)
    process.exitCode = 1
  })
