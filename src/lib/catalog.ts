
import { supabase } from './supabaseClient'

export type CatalogVariant = {
  id: string
  variant_name: string
  sku: string | null
  price: number
  stock_quantity: number
  low_stock_threshold: number
  is_active: boolean
  variant_image_path: string | null
}

export type CatalogImage = {
  storage_path: string
  alt_text: string | null
  is_primary: boolean
  sort_order: number
}

export type CatalogProduct = {
  id: string
  name: string
  slug: string
  description: string | null
  is_featured: boolean
  best_seller_motif_badge_count: number
  category: { name: string } | null
  variants: CatalogVariant[]
  images: CatalogImage[]
}

const PRODUCT_FIELDS = `
  id,
  name,
  slug,
  description,
  is_featured,
  best_seller_motif_badge_count,
  category:categories(name),
  variants:product_variants(
    id,
    variant_name,
    sku,
    price,
    stock_quantity,
    low_stock_threshold,
    is_active,
    variant_image_path
  ),
  images:product_images(
    storage_path,
    alt_text,
    is_primary,
    sort_order
  )
`

export async function fetchPublicProducts(): Promise<{
  products: CatalogProduct[]
  error: string | null
}> {
  const { data, error } = await supabase
    .from('products')
    .select(PRODUCT_FIELDS)
    .eq('is_active', true)
    .order('created_at', { ascending: false })
    // Keep motif cards in the same creation order used by the admin product/stock page.
    .order('created_at', { referencedTable: 'variants', ascending: true })

  if (error) {
    return { products: [], error: error.message }
  }

  return {
    products: (data ?? []) as unknown as CatalogProduct[],
    error: null,
  }
}

export async function fetchPublicProductById(
  productId: string,
): Promise<{
  product: CatalogProduct | null
  error: string | null
}> {
  const { data, error } = await supabase
    .from('products')
    .select(PRODUCT_FIELDS)
    .eq('id', productId)
    .eq('is_active', true)
    // Embedded variants follow the same creation order as the admin list.
    .order('created_at', { referencedTable: 'variants', ascending: true })
    .maybeSingle()

  if (error) {
    return { product: null, error: error.message }
  }

  return {
    product: data as unknown as CatalogProduct | null,
    error: null,
  }
}

export function getProductImageUrl(storagePath: string): string {
  const { data } = supabase.storage
    .from('product-images')
    .getPublicUrl(storagePath)

  return data.publicUrl
}
