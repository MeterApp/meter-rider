import { handleURLCallback } from '@stripe/stripe-react-native'
import { config } from '../src/auth'
import { isStripeReturn } from '../src/paymentSheet'

// A bank challenge resumes the sheet. Never route the callback or its query into the stack.
export async function redirectSystemPath({ path, initial }: { path: string; initial: boolean }) {
  if (path.includes('://oauth')) return initial ? '/' : null
  if (!config || !isStripeReturn(path, config.identifier)) return path
  try {
    await handleURLCallback(path)
  } catch {
    // Only the native sheet or a fresh booking status can establish success.
  }
  return initial ? '/' : null
}
