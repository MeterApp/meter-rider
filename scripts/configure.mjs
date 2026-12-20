import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { profile, setupKey, issuer, registration, uuid } from '../src/fleet.ts'
const {
  values,
  positionals: [input],
} = parseArgs({
  allowPositionals: true,
  options: {
    check: { type: 'boolean' },
    id: { type: 'string' },
    client: { type: 'string' },
    merchant: { type: 'string' },
  },
})
if (!setupKey.safeParse(input).success)
  throw Error(
    'Usage: npm run configure -- RIDER_APP_KEY [--check] [--id com.company.rider] [--merchant merchant.com.company.rider]',
  )
if (values.merchant && !/^merchant(\.[A-Za-z0-9-]+)+$/.test(values.merchant))
  throw Error(
    'Use the Apple Pay merchant ID from the fleet’s Apple team, like merchant.com.company.rider',
  )
const fleet = await profile(input, AbortSignal.timeout(15000))
const identifier = values.id ?? 'co.meterapp.rider.f' + fleet.id.replaceAll('-', '')
const body = registration(fleet.name, fleet.slug, identifier)
console.log(fleet.name, '\nCallback:', body.redirect_uris[0])
if (!values.check) {
  const prior = existsSync('rider.json') ? JSON.parse(readFileSync('rider.json', 'utf8')) : null
  let clientId =
    values.client ||
    (prior?.fleetId === fleet.id && prior?.identifier === identifier ? prior.clientId : null)
  if (!clientId) {
    const response = await fetch(issuer + '/oauth/clients/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
    })
    if (!response.ok)
      throw Error(
        'Public OAuth registration failed (' +
          response.status +
          '). Retry later or pass --client with a registered public client ID.',
      )
    const registration = await response.json()
    if (registration.client_secret) throw Error('Expected a public client')
    clientId = registration.client_id
  }
  const merchantId = values.merchant ?? (prior?.fleetId === fleet.id && prior?.identifier === identifier ? prior.merchantId : undefined)
  const config = {
    fleetId: fleet.id,
    identifier,
    name: fleet.name,
    ...(fleet.contact ? { contact: fleet.contact } : {}),
    clientId: uuid.parse(clientId),
    ...(merchantId ? { merchantId } : {}),
  }
  writeFileSync('rider.json', JSON.stringify(config, null, 2) + '\n')
  console.log('Saved rider.json. Rebuild the native app before running.')
  console.log(
    'In-app payments: ask Meter to bind OAuth client ' +
      config.clientId +
      ' to this fleet. Wallet setup requires this binding.',
  )
  if (!merchantId)
    console.log('Apple Pay: pass --merchant with the fleet’s Apple Pay merchant ID to offer it.')
}
