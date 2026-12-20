import { Platform } from 'react-native'
import {
  initPaymentSheet,
  initStripe,
  presentPaymentSheet,
  resetPaymentSheetCustomer,
} from '@stripe/stripe-react-native'
import { accessToken, config } from './auth'
import { payments } from './paymentSheet'

const native = payments(
  config,
  Platform.OS,
  { initPaymentSheet, initStripe, presentPaymentSheet },
  accessToken,
)
export const { openWallet, payBooking } = native
export async function clearWallet() {
  native.cancelPending()
  await resetPaymentSheetCustomer()
}
