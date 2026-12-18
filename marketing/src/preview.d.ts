/** Meter's store kit (GET /api/rider/fleets/{rider_pk_key}/store-kit), the parts the slides read. */
export interface StoreKitForSlides {
  fleet: {
    name: string
    short?: string
    color: string
    logo?: string | null
    city: string | null
    livery?: boolean
    rides: { name: string; service_class: string; capacity: number }[]
    vehicles?: {
      year?: number | string | null
      make: string
      model: string
      color?: string | null
      plate?: string | null
      image?: string | null
    }[]
    drivers?: { name: string; vehicle?: number | null; photo?: string | null }[]
    story?: { past?: string[] }
  }
}

export type SlideDevice = 'iphone-6.9' | 'iphone-6.5' | 'ipad-13'

export interface SlidePreview {
  /** The screenshot language the slides are in: en, es, de, ar or ja. */
  locale: string
  /** The device's pixel size; each page is drawn at exactly this size. */
  width: number
  height: number
  warnings: string[]
  slides: { id: string; html: string }[]
}

export function previewSlides(options: {
  kit: StoreKitForSlides
  locale?: string
  device?: SlideDevice
}): SlidePreview

export function screenshotLocale(ascLocale: string): string
export const DEVICES: Record<
  SlideDevice,
  { width: number; height: number; fit: string; label: string }
>
export const LOCALES: Record<string, { asc: string; intl: string; dir?: 'rtl'; name: string }>
export const SLIDES: readonly { id: string }[]
