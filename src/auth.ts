import * as Auth from 'expo-auth-session'
import Constants from 'expo-constants'
import * as SecureStore from 'expo-secure-store'
import { issuer, resource } from './fleet'

const settings = Constants.expoConfig?.extra?.rider
export const config = (settings?.fleetId ? settings : null) as {
  fleetId: string
  identifier: string
  clientId: string
  name: string
  contact?: string
  merchantId?: string
  maps?: 'apple' | 'drawn'
  /** Which platforms this build can get notifications on. */
  push?: { ios?: boolean; android?: boolean }
} | null
/** The name, color and logo from brand.json that dress the offline preview. */
export const previewBrand: { name?: string; color?: string; logo?: string } | null = config
  ? null
  : (Constants.expoConfig?.extra?.brand ?? null)
const discovery = {
  authorizationEndpoint: issuer + '/oauth/authorize',
  tokenEndpoint: issuer + '/oauth/token',
}
const storageKey = 'refresh.' + config?.clientId
const options = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY }
let session: Auth.TokenResponse | undefined
let pending: Promise<string> | undefined
let generation = 0
let writes = Promise.resolve()
function store(value?: string) {
  const op = writes.then(() =>
    value
      ? SecureStore.setItemAsync(storageKey, value, options)
      : SecureStore.deleteItemAsync(storageKey, options),
  )
  writes = op.catch(() => undefined)
  return op
}
async function accept(tokens: Auth.TokenResponse, version: number, previous?: string) {
  if (generation !== version) throw Error('Session ended')
  await store(tokens.refreshToken || previous)
  if (generation !== version) throw Error('Session ended')
  session = tokens
  return session.accessToken
}
export async function signIn() {
  if (!config) return true
  const version = ++generation
  const { clientId, identifier } = config
  const redirectUri = identifier + '://oauth'
  const request = new Auth.AuthRequest({
    clientId,
    redirectUri,
    scopes: ['openid', 'profile', 'email'],
    usePKCE: true,
    extraParams: { resource },
  })
  const result = await request.promptAsync(discovery, { preferEphemeralSession: true })
  if (result.type === 'cancel' || result.type === 'dismiss') return false
  if (
    result.type !== 'success' ||
    !request.codeVerifier ||
    !result.params.code ||
    result.params.state !== request.state
  )
    throw Error('Sign-in failed')
  const tokens = await Auth.exchangeCodeAsync(
    {
      clientId,
      redirectUri,
      code: result.params.code,
      extraParams: { code_verifier: request.codeVerifier, resource },
    },
    discovery,
  )
  await accept(tokens, version)
  return true
}
export async function signOut() {
  generation++
  pending = undefined
  session = undefined
  await store()
}
export function hasSession() {
  return config
    ? SecureStore.getItemAsync(storageKey, options).then(Boolean)
    : Promise.resolve(false)
}
export async function accessToken() {
  if (!config) throw Error('Preview')
  if (session && Auth.TokenResponse.isTokenFresh(session, -60)) return session.accessToken
  if (!pending) {
    const { clientId } = config
    const version = generation
    pending = (async () => {
      const refreshToken = await SecureStore.getItemAsync(storageKey, options)
      if (!refreshToken || generation !== version) throw Error('Sign in again')
      const next = await Auth.refreshAsync({ clientId, refreshToken }, discovery)
      return accept(next, version, refreshToken)
    })().finally(() => {
      if (generation === version) pending = undefined
    })
  }
  return pending
}
