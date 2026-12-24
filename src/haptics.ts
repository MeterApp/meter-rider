import * as Haptics from 'expo-haptics'

/** A light tick when a choice changes. */
export const tick = () => void Haptics.selectionAsync().catch(() => undefined)
/** The ride is ordered. */
export const success = () =>
  void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined)
