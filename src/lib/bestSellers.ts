import { supabase } from './supabaseClient'

/** Public aggregate only: deliberately contains no customer/order identifiers. */
export type BestSellerStat = {
  product_id: string
  product_name: string
  product_slug: string
  product_image_path: string | null
  product_total_sold: number
  variant_id: string
  variant_name: string
  variant_image_path: string | null
  variant_total_sold: number
  is_top_variant: boolean
}

export type BestSellerProduct = BestSellerStat & {
  topVariant: BestSellerStat | null
}

export async function fetchBestSellerStats(): Promise<{
  stats: BestSellerStat[]
  error: string | null
}> {
  const { data, error } = await supabase.rpc('get_public_best_seller_stats')
  if (error) return { stats: [], error: error.message }

  const stats = ((data ?? []) as Array<Record<string, unknown>>).map((row) => ({
    product_id: String(row.product_id ?? ''),
    product_name: String(row.product_name ?? ''),
    product_slug: String(row.product_slug ?? ''),
    product_image_path: typeof row.product_image_path === 'string' ? row.product_image_path : null,
    product_total_sold: Number(row.product_total_sold) || 0,
    variant_id: String(row.variant_id ?? ''),
    variant_name: String(row.variant_name ?? ''),
    variant_image_path: typeof row.variant_image_path === 'string' ? row.variant_image_path : null,
    variant_total_sold: Number(row.variant_total_sold) || 0,
    is_top_variant: row.is_top_variant === true,
  })) satisfies BestSellerStat[]

  return { stats, error: null }
}

/** Default remains visible until an admin explicitly saves the hidden state. */
export async function fetchPublicSoldCountVisibility(): Promise<boolean> {
  try {
    const { data, error } = await supabase
      .from('store_settings')
      .select('setting_value')
      .eq('setting_key', 'public_show_sold_count')
      .eq('is_public', true)
      .maybeSingle()

    if (error || !data) return true
    const value = data.setting_value as unknown
    if (typeof value === 'boolean') return value
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      const enabled = (value as Record<string, unknown>).enabled
      if (typeof enabled === 'boolean') return enabled
    }
    return true
  } catch {
    return true
  }
}

export function getTopBestSellerProducts(stats: BestSellerStat[]): BestSellerProduct[] {
  const byProduct = new Map<string, BestSellerStat[]>()
  for (const stat of stats) {
    if (!stat.product_id) continue
    const list = byProduct.get(stat.product_id) ?? []
    list.push(stat)
    byProduct.set(stat.product_id, list)
  }

  return [...byProduct.values()]
    .map((rows) => {
      const first = rows[0]
      const topVariant = rows.find((row) => row.is_top_variant) ?? null
      return { ...first, topVariant }
    })
    .filter((product) => product.product_total_sold > 0)
    .sort((a, b) => b.product_total_sold - a.product_total_sold
      || a.product_name.localeCompare(b.product_name, 'id'))
    .slice(0, 3)
}
