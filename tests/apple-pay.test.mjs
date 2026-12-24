import assert from 'node:assert/strict'
import test from 'node:test'
import { provision } from '../scripts/apple-pay.mjs'

const app = { identifier: 'com.example.rider', merchantId: 'merchant.com.example.rider' }
const csr = '-----BEGIN CERTIFICATE REQUEST-----\nYWJj\n-----END CERTIFICATE REQUEST-----\n'

function apple() {
  const writes = []
  const resources = {
    ['/v1/bundleIds?filter[identifier]=' + app.identifier]: [
      { id: 'B', attributes: { identifier: app.identifier, platform: 'IOS' } },
    ],
    ['/v1/merchantIds?filter[identifier]=' + app.merchantId]: [],
    '/v1/bundleIds/B/bundleIdCapabilities': [],
    // Apple answers 400 to a certificateType filter here, so the list also holds other types.
    '/v1/merchantIds/M/certificates': [
      {
        attributes: {
          certificateType: 'APPLE_PAY_MERCHANT_IDENTITY',
          expirationDate: '2027-01-01',
        },
      },
    ],
  }
  async function api(path, options) {
    if (!options) {
      assert.ok(resources[path], 'Apple rejects ' + path)
      return { data: resources[path] }
    }
    assert.equal(options.method, 'POST')
    const { data } = options.body
    assert.equal(path, '/v1/' + data.type)
    writes.push(data)
    if (data.type === 'merchantIds') {
      const merchant = { ...data, id: 'M' }
      resources['/v1/merchantIds?filter[identifier]=' + app.merchantId].push(merchant)
      return { data: merchant }
    }
    if (data.type === 'bundleIdCapabilities') {
      resources['/v1/bundleIds/B/bundleIdCapabilities'].push(data)
      return { data }
    }
    const cert = {
      attributes: {
        certificateType: 'APPLE_PAY',
        certificateContent: 'YWJj',
        expirationDate: '2028-12-21',
      },
    }
    resources['/v1/merchantIds/M/certificates'].push(cert)
    return { data: cert }
  }
  return { api, writes, resources }
}

test('Apple Pay preview is read-only and applying twice never replaces a certificate', async () => {
  const { api, writes } = apple()
  const plan = await provision(api, app, { csr })
  assert.equal(plan.actions.length, 3)
  assert.equal(writes.length, 0)
  const { certificate } = await provision(api, app, { apply: true, csr })
  assert.equal(certificate.toString(), 'abc')
  assert.equal(writes[0].attributes.identifier, app.merchantId)
  assert.equal(writes[1].attributes.capabilityType, 'APPLE_PAY')
  assert.deepEqual(writes[1].relationships.bundleId.data, { type: 'bundleIds', id: 'B' })
  assert.deepEqual(writes[2].attributes, { certificateType: 'APPLE_PAY', csrContent: csr })
  assert.deepEqual(writes[2].relationships.merchantId.data, { type: 'merchantIds', id: 'M' })
  const again = await provision(api, app, { apply: true, csr })
  assert.equal(again.certificate, undefined)
  assert.equal(writes.length, 3)
})

test('Apple Pay refuses private keys and missing or wrong bundle IDs before writing', async () => {
  const { api, writes, resources } = apple()
  await assert.rejects(
    provision(api, app, { apply: true, csr: '-----BEGIN PRIVATE KEY-----' }),
    /Stripe/,
  )
  resources['/v1/bundleIds?filter[identifier]=' + app.identifier][0].attributes.identifier +=
    '.other'
  await assert.rejects(provision(api, app, { apply: true, csr }), /exact iOS/)
  assert.equal(writes.length, 0)
})
