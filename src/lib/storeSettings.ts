import { supabase } from './supabaseClient'

export type PublicBusinessProfile = {
  address: string
  google_maps_url: string
  operating_hours: string
  open_time: string
  close_time: string
  closed_day: string
  national_holidays_open: boolean
  instagram_handle: string
  instagram_url: string
  facebook_name: string
  facebook_url: string
  whatsapp_display: string
  whatsapp_number: string
}

export const DEFAULT_PUBLIC_BUSINESS_PROFILE: PublicBusinessProfile = {
  address: 'Jalan Semboja No 58 RT04/RW03 Kelurahan Pakembaran, Kec. Slawi, Kab. Tegal, Jawa Tengah',
  google_maps_url: '',
  operating_hours: 'Senin–Sabtu, 08.00–17.00 WIB',
  open_time: '08:00',
  close_time: '17:00',
  closed_day: 'Minggu',
  national_holidays_open: true,
  instagram_handle: '@ononan_batik.id',
  instagram_url: 'https://www.instagram.com/ononan_batik.id/',
  facebook_name: 'Ononanbatik',
  facebook_url: '',
  whatsapp_display: '+62 852-1337-5596',
  whatsapp_number: '6285213375596',
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}

export async function fetchPublicBusinessProfile(): Promise<PublicBusinessProfile> {
  try {
    const { data, error } = await supabase
      .from('store_settings')
      .select('setting_value')
      .eq('setting_key', 'public_business_profile')
      .eq('is_public', true)
      .maybeSingle()

    if (error || !data || !isPlainObject(data.setting_value)) {
      return DEFAULT_PUBLIC_BUSINESS_PROFILE
    }

    const saved = data.setting_value
    const profile = { ...DEFAULT_PUBLIC_BUSINESS_PROFILE }
    for (const key of Object.keys(profile) as (keyof PublicBusinessProfile)[]) {
      const candidate = saved[key]
      if (key === 'national_holidays_open') {
        if (typeof candidate === 'boolean') profile.national_holidays_open = candidate
      } else if (typeof candidate === 'string') {
        profile[key] = candidate
      }
    }
    // Keep older settings records compatible while the structured fields are introduced.
    if (!saved.open_time && typeof saved.operating_hours === 'string') {
      const match = saved.operating_hours.match(/(\d{1,2}[.:]\d{2})\s*[–-]\s*(\d{1,2}[.:]\d{2})/)
      if (match) {
        profile.open_time = match[1].replace('.', ':').padStart(5, '0')
        profile.close_time = match[2].replace('.', ':').padStart(5, '0')
      }
    }
    profile.operating_hours = `Senin–Sabtu, ${profile.open_time.replace(':', '.')}–${profile.close_time.replace(':', '.')} WIB`
    return profile
  } catch {
    return DEFAULT_PUBLIC_BUSINESS_PROFILE
  }
}
