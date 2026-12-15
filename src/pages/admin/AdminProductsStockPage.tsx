
import { getProductImageUrl, type CatalogSize } from '../../lib/catalog'
import AdminVariantSizes from './AdminVariantSizes'
import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { supabase } from '../../lib/supabaseClient'
import './Admin.css'
import './AdminExpandDetail.css'
import AdminSidebar from './AdminSidebar'
import SearchIcon from '../../components/SearchIcon'
import AdminEmptySearchState from '../../components/AdminEmptySearchState'
import '../../SearchStyles.css'
import '../../AdminSearchFix.css'
import { showAppConfirm } from '../../lib/showAppConfirm'
import ToggleSwitch from '../../components/ToggleSwitch'

type Category = {
  id: string
  name: string
  slug: string
  is_active: boolean
  sort_order: number
}

type ProductVariant = {
  id: string
  product_id: string
  variant_name: string
  sku: string | null
  price: number | string
  stock_quantity: number
  low_stock_threshold: number
  is_active: boolean
  variant_image_path: string | null
  sizes: CatalogSize[]
}


type ProductSizeTemplate = {
  id: string
  product_id: string
  size_label: string
  sort_order: number
  is_active: boolean
}

type ProductVariantSizeRow = {
  id: string
  variant_id: string
  size_label: string
  stock_quantity: number
  low_stock_threshold: number
  is_active: boolean
  is_template_size: boolean
  sort_order: number
}

type ProductImage = {
  id: string
  product_id: string
  storage_path: string
  alt_text: string | null
  is_primary: boolean
  sort_order: number
}

type Product = {
  id: string
  name: string
  slug: string
  description: string | null
  category_id: string | null
  is_active: boolean
  is_featured: boolean
  best_seller_motif_badge_count: number
  images: ProductImage[]
  variants: ProductVariant[]
  sizeTemplates: ProductSizeTemplate[]
}

type StockMovement = {
  id: string
  product_name_snapshot: string
  variant_name_snapshot: string | null
  size_name_snapshot: string | null
  movement_type: 'restock' | 'sale' | 'online_reservation' | 'cancellation_return' | 'adjustment'
  quantity_change: number
  note: string | null
  created_at: string
}


function slugify(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

const MAX_SOURCE_IMAGE_BYTES = 15 * 1024 * 1024
const MAX_STORED_IMAGE_BYTES = 4.7 * 1024 * 1024
const MAX_IMAGE_DIMENSION = 2000
const MAX_IMAGE_PIXELS = 36_000_000

function getVariantImageExtension(file: File): string | null {
  if (file.type === 'image/jpeg') return 'jpg'
  if (file.type === 'image/png') return 'png'
  if (file.type === 'image/webp') return 'webp'
  return null
}

function canvasToWebp(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob || blob.type !== 'image/webp') {
        reject(new Error('Browser tidak berhasil mengubah foto ke WebP. Perbarui browser atau pilih foto lain.'))
        return
      }
      resolve(blob)
    }, 'image/webp', quality)
  })
}

/**
 * Normalize JPEG/PNG uploads to WebP in the browser before sending them to
 * Supabase Storage. The source file is never uploaded and no server secret is
 * needed. Large phone images are resized to a 2,000 px long edge.
 */
async function convertAdminImageToWebp(file: File): Promise<File> {
  if (!getVariantImageExtension(file)) {
    throw new Error('Format foto harus JPEG, PNG, atau WebP.')
  }
  if (file.size > MAX_SOURCE_IMAGE_BYTES) {
    throw new Error('Ukuran foto asli maksimal 15 MB. Pilih foto yang lebih kecil.')
  }

  // A reasonably sized WebP is already optimized; keep its original bytes.
  if (file.type === 'image/webp' && file.size <= MAX_STORED_IMAGE_BYTES) {
    return file
  }

  let bitmap: ImageBitmap | null = null
  let objectUrl: string | null = null

  try {
    let source: CanvasImageSource
    let sourceWidth = 0
    let sourceHeight = 0

    if (typeof createImageBitmap === 'function') {
      try {
        bitmap = await createImageBitmap(file)
      } catch {
        // Fall back to the HTMLImageElement decoder for older mobile browsers.
        bitmap = null
      }
    }

    if (bitmap) {
      source = bitmap
      sourceWidth = bitmap.width
      sourceHeight = bitmap.height
    } else {
      objectUrl = URL.createObjectURL(file)
      const image = new Image()
      image.decoding = 'async'
      image.src = objectUrl
      await image.decode()
      source = image
      sourceWidth = image.naturalWidth
      sourceHeight = image.naturalHeight
    }

    if (!sourceWidth || !sourceHeight) {
      throw new Error('Dimensi foto tidak dapat dibaca.')
    }
    if (sourceWidth * sourceHeight > MAX_IMAGE_PIXELS) {
      throw new Error('Resolusi foto terlalu besar untuk diproses di HP. Pilih foto dengan resolusi standar.')
    }

    const scale = Math.min(1, MAX_IMAGE_DIMENSION / Math.max(sourceWidth, sourceHeight))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(sourceWidth * scale))
    canvas.height = Math.max(1, Math.round(sourceHeight * scale))

    const context = canvas.getContext('2d', { alpha: false })
    if (!context) throw new Error('Browser tidak dapat memproses gambar.')
    context.imageSmoothingEnabled = true
    context.imageSmoothingQuality = 'high'
    context.drawImage(source, 0, 0, canvas.width, canvas.height)

    let webpBlob: Blob | null = null
    for (const quality of [0.88, 0.84, 0.8, 0.76, 0.72]) {
      webpBlob = await canvasToWebp(canvas, quality)
      if (webpBlob.size <= MAX_STORED_IMAGE_BYTES) break
    }

    if (!webpBlob || webpBlob.size > MAX_STORED_IMAGE_BYTES) {
      throw new Error('Hasil kompresi masih melebihi 4,7 MB. Pilih foto dengan ukuran atau resolusi lebih kecil.')
    }

    const baseName = file.name.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9_-]+/g, '-') || 'foto-produk'
    return new File([webpBlob], `${baseName}.webp`, {
      type: 'image/webp',
      lastModified: Date.now(),
    })
  } catch (error) {
    if (error instanceof Error) throw error
    throw new Error('Foto gagal diproses menjadi WebP. Coba pilih foto lain.', { cause: error })
  } finally {
    bitmap?.close()
    if (objectUrl) URL.revokeObjectURL(objectUrl)
  }
}

/**
 * Remove a product image only after verifying that neither the product gallery
 * nor any motif still references the object. If a reference query fails, keep
 * the file; a harmless leftover is safer than a broken product image.
 */
async function removeProductImageIfUnreferenced(
  storagePath: string,
): Promise<{ status: 'deleted' | 'referenced' | 'error'; error: string | null }> {
  const [galleryRefs, variantRefs] = await Promise.all([
    supabase
      .from('product_images')
      .select('id')
      .eq('storage_path', storagePath)
      .limit(1),
    supabase
      .from('product_variants')
      .select('id')
      .eq('variant_image_path', storagePath)
      .limit(1),
  ])

  if (galleryRefs.error || variantRefs.error) {
    return {
      status: 'error',
      error: galleryRefs.error?.message || variantRefs.error?.message || 'Referensi foto tidak dapat diperiksa.',
    }
  }

  if ((galleryRefs.data?.length ?? 0) > 0 || (variantRefs.data?.length ?? 0) > 0) {
    return { status: 'referenced', error: null }
  }

  const { error } = await supabase.storage
    .from('product-images')
    .remove([storagePath])

  return error
    ? { status: 'error', error: error.message }
    : { status: 'deleted', error: null }
}

async function uploadVariantImage(
  file: File,
  productId: string,
  variantId: string,
): Promise<{ path: string | null; error: string | null }> {
  try {
    const optimizedFile = await convertAdminImageToWebp(file)
    const path = `${productId}/variants/${variantId}/${crypto.randomUUID()}.webp`
    const { error } = await supabase.storage
      .from('product-images')
      .upload(path, optimizedFile, {
        contentType: 'image/webp',
        cacheControl: '31536000',
        upsert: false,
      })

    if (error) return { path: null, error: error.message }
    return { path, error: null }
  } catch (error) {
    return {
      path: null,
      error: error instanceof Error ? error.message : 'Foto gagal diproses atau diunggah.',
    }
  }
}

function formatRupiah(value: number) {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(value)
}

function appendUniqueSizeLabel(current: string[], rawLabel: string): { next: string[] | null; error: string | null } {
  const label = rawLabel.trim()
  if (!label) return { next: null, error: 'Tulis satu ukuran terlebih dahulu.' }
  if (label.length > 40) return { next: null, error: 'Nama ukuran maksimal 40 karakter.' }
  if (current.length >= 30) return { next: null, error: 'Maksimal 30 ukuran untuk satu produk.' }
  if (current.some((item) => item.toLocaleLowerCase('id-ID') === label.toLocaleLowerCase('id-ID'))) {
    return { next: null, error: `Ukuran "${label}" sudah ada.` }
  }
  return { next: [...current, label], error: null }
}

/**
 * Simpan ukuran standar melalui tabel yang sudah tersedia pada migrasi 01/02.
 * Tidak bergantung pada RPC SQL 03, sehingga perubahan tetap bisa tersimpan
 * walaupun fungsi RPC belum masuk ke schema cache Supabase.
 */
async function saveProductSizeTemplatesDirect(productId: string, rawLabels: string[]) {
  const labels = rawLabels.map((label) => label.trim()).filter(Boolean)
  const normalizedLabels = labels.map((label) => label.toLocaleLowerCase('id-ID'))
  if (new Set(normalizedLabels).size !== normalizedLabels.length) {
    throw new Error('Ada nama ukuran yang sama. Hapus ukuran duplikat sebelum menyimpan.')
  }
  if (labels.length > 30) throw new Error('Maksimal 30 ukuran standar untuk satu produk.')

  const [templatesResult, variantsResult] = await Promise.all([
    supabase
      .from('product_size_templates')
      .select('id, product_id, size_label, sort_order, is_active')
      .eq('product_id', productId),
    supabase
      .from('product_variants')
      .select('id, low_stock_threshold')
      .eq('product_id', productId),
  ])

  if (templatesResult.error) {
    throw new Error(`Daftar ukuran standar gagal dibaca: ${templatesResult.error.message}`)
  }
  if (variantsResult.error) {
    throw new Error(`Daftar motif gagal dibaca: ${variantsResult.error.message}`)
  }

  const currentTemplates = (templatesResult.data ?? []) as ProductSizeTemplate[]
  const variants = (variantsResult.data ?? []) as Array<{ id: string; low_stock_threshold: number }>
  const variantIds = variants.map((variant) => variant.id)

  let currentVariantSizes: ProductVariantSizeRow[] = []
  if (variantIds.length > 0) {
    const { data, error } = await supabase
      .from('product_variant_sizes')
      .select('id, variant_id, size_label, stock_quantity, low_stock_threshold, is_active, is_template_size, sort_order')
      .in('variant_id', variantIds)
    if (error) throw new Error(`Stok ukuran motif gagal dibaca: ${error.message}`)
    currentVariantSizes = (data ?? []) as ProductVariantSizeRow[]
  }

  const wanted = new Set(normalizedLabels)
  const removedTemplateLabels = currentTemplates
    .filter((template) => template.is_active && !wanted.has(template.size_label.trim().toLocaleLowerCase('id-ID')))
    .map((template) => template.size_label.trim().toLocaleLowerCase('id-ID'))
  const removedSet = new Set(removedTemplateLabels)
  const sizesBlockingRemoval = currentVariantSizes.filter((size) =>
    size.is_template_size
    && removedSet.has(size.size_label.trim().toLocaleLowerCase('id-ID'))
    && Number(size.stock_quantity) > 0,
  )
  if (sizesBlockingRemoval.length > 0) {
    const blockingNames = [...new Set(sizesBlockingRemoval.map((size) => size.size_label))].join(', ')
    throw new Error(`Ukuran ${blockingNames} masih memiliki stok. Kosongkan stok pada semua motif sebelum menghapus ukuran standar.`)
  }

  // Simpan template produk; baris lama diaktifkan kembali, bukan dibuat duplikat.
  for (let index = 0; index < labels.length; index += 1) {
    const label = labels[index]
    const existing = currentTemplates.find((template) =>
      template.size_label.trim().toLocaleLowerCase('id-ID') === label.toLocaleLowerCase('id-ID'),
    )

    if (existing) {
      const { data, error } = await supabase
        .from('product_size_templates')
        .update({ size_label: label, sort_order: index, is_active: true, updated_at: new Date().toISOString() })
        .eq('id', existing.id)
        .select('id')
        .maybeSingle()
      if (error || !data) throw new Error(`Ukuran standar ${label} gagal diperbarui: ${error?.message || 'Tidak ada baris yang berubah.'}`)
    } else {
      const { data, error } = await supabase
        .from('product_size_templates')
        .insert({ product_id: productId, size_label: label, sort_order: index, is_active: true })
        .select('id')
        .single()
      if (error || !data) throw new Error(`Ukuran standar ${label} gagal ditambahkan: ${error?.message || 'ID ukuran tidak diterima.'}`)
      currentTemplates.push({ id: data.id, product_id: productId, size_label: label, sort_order: index, is_active: true })
    }
  }

  // Terapkan ukuran standar ke semua motif. Stok yang sudah ada tidak disentuh.
  const pendingSizeInserts: Array<{
    variant_id: string
    size_label: string
    stock_quantity: number
    low_stock_threshold: number
    is_active: boolean
    is_template_size: boolean
    sort_order: number
  }> = []

  for (const variant of variants) {
    for (let index = 0; index < labels.length; index += 1) {
      const label = labels[index]
      const existingSize = currentVariantSizes.find((size) =>
        size.variant_id === variant.id
        && size.size_label.trim().toLocaleLowerCase('id-ID') === label.toLocaleLowerCase('id-ID'),
      )

      if (existingSize) {
        const { data, error } = await supabase
          .from('product_variant_sizes')
          .update({ size_label: label, is_active: true, is_template_size: true, sort_order: index, updated_at: new Date().toISOString() })
          .eq('id', existingSize.id)
          .select('id')
          .maybeSingle()
        if (error || !data) throw new Error(`Ukuran ${label} pada salah satu motif gagal disinkronkan: ${error?.message || 'Tidak ada baris yang berubah.'}`)
      } else {
        pendingSizeInserts.push({
          variant_id: variant.id,
          size_label: label,
          stock_quantity: 0,
          low_stock_threshold: Number(variant.low_stock_threshold) || 0,
          is_active: true,
          is_template_size: true,
          sort_order: index,
        })
      }
    }
  }

  if (pendingSizeInserts.length > 0) {
    const { error } = await supabase.from('product_variant_sizes').insert(pendingSizeInserts)
    if (error) throw new Error(`Ukuran standar berhasil dicatat, tetapi penyiapan stok pada motif gagal: ${error.message}`)
  }

  // Ukuran yang dikeluarkan dari standar dinonaktifkan jika stoknya 0.
  // Baris stok tidak dihapus agar riwayat dan identitas ukuran tetap aman.
  const rowsToDeactivate = currentVariantSizes.filter((size) =>
    size.is_template_size
    && removedSet.has(size.size_label.trim().toLocaleLowerCase('id-ID'))
    && Number(size.stock_quantity) === 0
    && size.is_active,
  )
  if (rowsToDeactivate.length > 0) {
    const { error } = await supabase
      .from('product_variant_sizes')
      .update({ is_active: false, updated_at: new Date().toISOString() })
      .in('id', rowsToDeactivate.map((size) => size.id))
    if (error) throw new Error(`Ukuran lama gagal dinonaktifkan: ${error.message}`)
  }

  const templateRowsToDeactivate = currentTemplates.filter((template) =>
    template.is_active && !wanted.has(template.size_label.trim().toLocaleLowerCase('id-ID')),
  )
  if (templateRowsToDeactivate.length > 0) {
    const { error } = await supabase
      .from('product_size_templates')
      .update({ is_active: false, updated_at: new Date().toISOString() })
      .in('id', templateRowsToDeactivate.map((template) => template.id))
    if (error) throw new Error(`Ukuran standar lama gagal dinonaktifkan: ${error.message}`)
  }
}

export default function AdminProductsStockPage() {
  const navigate = useNavigate()

  const [loading, setLoading] = useState(true)
  const [categories, setCategories] = useState<Category[]>([])
  const [products, setProducts] = useState<Product[]>([])
  const [productSearch, setProductSearch] = useState('')
  
const [stockMovements, setStockMovements] =
  useState<StockMovement[]>([])
  
const [photoTarget, setPhotoTarget] = useState<Product | null>(null)
const [photoFile, setPhotoFile] = useState<File | null>(null)
const [photoAlt, setPhotoAlt] = useState('')
const [savingPhoto, setSavingPhoto] = useState(false)
const [deletingPhotoId, setDeletingPhotoId] = useState<string | null>(null)

const [editingProduct, setEditingProduct] = useState<Product | null>(null)
const [editProductName, setEditProductName] = useState('')
const [editCategoryId, setEditCategoryId] = useState('')
const [editDescription, setEditDescription] = useState('')
const [editProductBestSellerMotifCount, setEditProductBestSellerMotifCount] = useState('1')
const [editProductSizes, setEditProductSizes] = useState<string[]>([])
const [editProductSizeDraft, setEditProductSizeDraft] = useState('')
const [editProductActive, setEditProductActive] = useState(true)
const [savingProductEdit, setSavingProductEdit] = useState(false)

const [editingVariant, setEditingVariant] = useState<ProductVariant | null>(null)
const [editVariantName, setEditVariantName] = useState('')
const [editVariantSku, setEditVariantSku] = useState('')
const [editVariantPrice, setEditVariantPrice] = useState('')
const [editVariantMinimumStock, setEditVariantMinimumStock] = useState('5')
const [editVariantImageFile, setEditVariantImageFile] = useState<File | null>(null)
const [editVariantActive, setEditVariantActive] = useState(true)
const [savingVariantEdit, setSavingVariantEdit] = useState(false)

const [addVariantTarget, setAddVariantTarget] = useState<Product | null>(null)
const [newVariantName, setNewVariantName] = useState('')
const [newVariantSku, setNewVariantSku] = useState('')
const [newVariantPrice, setNewVariantPrice] = useState('')
const [newVariantMinimumStock, setNewVariantMinimumStock] = useState('5')
const [newVariantImageFile, setNewVariantImageFile] = useState<File | null>(null)
const [savingVariantAdd, setSavingVariantAdd] = useState(false)

const [historyError, setHistoryError] = useState('')

  const [pageError, setPageError] = useState('')
  const [message, setMessage] = useState('')

  const [categoryName, setCategoryName] = useState('')
  const [savingCategory, setSavingCategory] = useState(false)

  const [productName, setProductName] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [description, setDescription] = useState('')
  const [newProductBestSellerMotifCount, setNewProductBestSellerMotifCount] = useState('1')
  const [variantName, setVariantName] = useState('Default')
  const [sku, setSku] = useState('')
  const [price, setPrice] = useState('')
  const [initialStock, setInitialStock] = useState('0')
  const [minimumStock, setMinimumStock] = useState('5')
  const [newProductSizes, setNewProductSizes] = useState<string[]>([])
  const [newProductSizeDraft, setNewProductSizeDraft] = useState('')
  const [savingProduct, setSavingProduct] = useState(false)

  const [restockTarget, setRestockTarget] =
    useState<ProductVariant | null>(null)
  const [restockQuantity, setRestockQuantity] = useState('1')
  const [restockNote, setRestockNote] = useState('')
  const [savingRestock, setSavingRestock] = useState(false)

  const [reloadKey, setReloadKey] = useState(0)
  const [showStockAlerts, setShowStockAlerts] = useState(false)
  const [expandedMovementId, setExpandedMovementId] = useState<string | null>(null)
  const [expandedProductId, setExpandedProductId] = useState<string | null>(null)
  const [expandedVariantId, setExpandedVariantId] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false

    async function loadData() {
      setLoading(true)
      setPageError('')

      try {
        const {
          data: { session },
          error: sessionError,
        } = await supabase.auth.getSession()

        if (!session || sessionError) {
          navigate('/admin/login', { replace: true })
          return
        }

        const { data: profile, error: profileError } = await supabase
          .from('admin_profiles')
          .select('role, is_active')
          .eq('user_id', session.user.id)
          .maybeSingle()

        if (
          profileError ||
          !profile ||
          !profile.is_active ||
          !['owner', 'admin'].includes(profile.role)
        ) {
          await supabase.auth.signOut()
          navigate('/admin/login', { replace: true })
          return
        }

        const [categoryResult,productResult,variantResult,imageResult,sizeResult,templateResult,
        ] = await Promise.all([
            supabase
              .from('categories')
              .select('id, name, slug, is_active, sort_order')
              .order('sort_order')
              .order('name'),

            supabase
              .from('products')
              .select(
                'id, name, slug, description, category_id, is_active, is_featured, best_seller_motif_badge_count',
              )
              .order('created_at', { ascending: false }),

            supabase
              .from('product_variants')
              .select(
                'id, product_id, variant_name, sku, price, stock_quantity, low_stock_threshold, is_active, variant_image_path',
              )
              .order('created_at'),

            
        supabase
            .from('product_images')
            .select(
                'id, product_id, storage_path, alt_text, is_primary, sort_order',
            )
            .order('sort_order'),

            supabase
              .from('product_variant_sizes')
              .select('id, variant_id, size_label, stock_quantity, low_stock_threshold, is_active, is_template_size, sort_order')
              .order('sort_order')
              .order('created_at'),

            supabase
              .from('product_size_templates')
              .select('id, product_id, size_label, sort_order, is_active')
              .order('sort_order'),
          ])

        if (cancelled) return

        const queryError =
        categoryResult.error ||
        productResult.error ||
        variantResult.error ||
        imageResult.error ||
        sizeResult.error ||
        templateResult.error

        if (queryError) {
          setPageError(
            `Data belum dapat dimuat: ${queryError.message}`,
          )
          return
        }

        const allSizes = (sizeResult.data ?? []) as (CatalogSize & { variant_id: string })[]
        const allTemplates = (templateResult.data ?? []) as ProductSizeTemplate[]
        const allVariants =
          (variantResult.data ?? []) as ProductVariant[]

        const allProducts = (productResult.data ?? []) as Omit<
            Product,
            'variants' | 'images' | 'sizeTemplates'
            >[]

        setCategories((categoryResult.data ?? []) as Category[])
        const allImages = (imageResult.data ?? []) as ProductImage[]
        setProducts(
  allProducts.map((product) => ({
    ...product,
    variants: allVariants.filter(
      (variant) => variant.product_id === product.id,
    ).map((variant) => ({
      ...variant,
      sizes: allSizes.filter((size) => size.variant_id === variant.id),
    })),
    images: allImages.filter(
      (image) => image.product_id === product.id,
    ),
    sizeTemplates: allTemplates.filter((template) => template.product_id === product.id),
  })),
)
        
const {
  data: movementData,
  error: movementError,
} = await supabase
  .from('stock_movements')
  .select(
    'id, product_name_snapshot, variant_name_snapshot, size_name_snapshot, movement_type, quantity_change, note, created_at',
  )
  .order('created_at', { ascending: false })
  .limit(50)

if (cancelled) return

if (movementError) {
  setHistoryError('Riwayat stok belum dapat dimuat.')
  console.error('Gagal memuat riwayat stok:', movementError)
} else {
  setStockMovements((movementData ?? []) as StockMovement[])
  setHistoryError('')
}

      } catch (error) {
        if (!cancelled) {
          console.error('Gagal memuat produk dan stok:', error)
          setPageError(
            'Gagal menghubungi database. Silakan coba kembali.',
          )
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    void loadData()

    return () => {
      cancelled = true
    }
  }, [navigate, reloadKey])

  async function handleAddCategory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setMessage('')
    setPageError('')

    const name = categoryName.trim()
    if (!name) return

    setSavingCategory(true)

    try {
      const { error } = await supabase.from('categories').insert({
        name,
        slug: slugify(name),
        is_active: true,
        sort_order: 0,
      })

      if (error) {
        setPageError(
          `Kategori belum berhasil disimpan: ${error.message}`,
        )
        return
      }

      setCategoryName('')
      setMessage(`Kategori "${name}" berhasil ditambahkan.`)
      setReloadKey((key) => key + 1)
    } finally {
      setSavingCategory(false)
    }
  }

  function handleAddNewProductSize() {
    const result = appendUniqueSizeLabel(newProductSizes, newProductSizeDraft)
    if (result.error || !result.next) {
      setPageError(result.error || 'Ukuran belum dapat ditambahkan.')
      return
    }
    setNewProductSizes(result.next)
    setNewProductSizeDraft('')
    setPageError('')
  }

  function handleAddEditProductSize() {
    const result = appendUniqueSizeLabel(editProductSizes, editProductSizeDraft)
    if (result.error || !result.next) {
      setPageError(result.error || 'Ukuran belum dapat ditambahkan.')
      return
    }
    setEditProductSizes(result.next)
    setEditProductSizeDraft('')
    setPageError('')
  }

  async function handleAddProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setMessage('')
    setPageError('')

    const numericPrice = Number(price)
    const stock = Number(initialStock)
    const threshold = Number(minimumStock)
    const bestSellerMotifCount = Number(newProductBestSellerMotifCount)
    const sizeLabels = newProductSizes
    const name = productName.trim()
    const variant = variantName.trim() || 'Default'

    if (
      !name ||
      !slugify(name) ||
      price.trim() === '' ||
      !Number.isFinite(numericPrice) ||
      numericPrice < 0 ||
      !Number.isInteger(stock) ||
      stock < 0 ||
      !Number.isInteger(threshold) ||
      threshold < 0 ||
      !Number.isInteger(bestSellerMotifCount) ||
      sizeLabels.length > 30 ||
      bestSellerMotifCount < 1 ||
      bestSellerMotifCount > 10
    ) {
      setPageError(
        'Periksa nama produk, harga, stok awal, batas minimum stok, maksimal 30 ukuran, dan jumlah label Best Seller (1–10).',
      )
      return
    }

    setSavingProduct(true)

    try {
      const productSlug = slugify(name)
      const { data: existingProduct, error: slugLookupError } = await supabase
        .from('products')
        .select('id, name')
        .eq('slug', productSlug)
        .maybeSingle()

      if (slugLookupError) {
        setPageError(`Nama produk belum dapat diperiksa: ${slugLookupError.message}`)
        return
      }

      if (existingProduct) {
        setPageError(
          `Produk dengan nama/slug serupa sudah ada ("${existingProduct.name}"). Jangan buat produk baru untuk setiap motif. Buka produk tersebut, lalu gunakan tombol "Tambah Varian" untuk menambahkan Motif 1, Motif 2, dan seterusnya.`,
        )
        return
      }

      const { data: newProduct, error: productError } = await supabase
        .from('products')
        .insert({
          name,
          slug: productSlug,
          category_id: categoryId || null,
          description: description.trim() || null,
          is_active: true,
          is_featured: false,
          best_seller_motif_badge_count: bestSellerMotifCount,
        })
        .select('id')
        .single()

      if (productError || !newProduct) {
        const duplicateSlug = productError?.code === '23505'
          || productError?.message?.includes('products_slug_key')
        setPageError(
          duplicateSlug
            ? 'Produk belum dibuat karena nama/slug sudah dipakai. Gunakan produk yang sudah ada, lalu tambahkan motif lewat tombol "Tambah Varian".'
            : `Produk belum berhasil dibuat: ${productError?.message ?? 'ID produk tidak ditemukan.'}`,
        )
        return
      }

      if (sizeLabels.length > 0) {
        const { error: templateError } = await supabase.from('product_size_templates').insert(
          sizeLabels.map((size_label, index) => ({
            product_id: newProduct.id,
            size_label,
            sort_order: index,
            is_active: true,
          })),
        )
        if (templateError) {
          await supabase.from('products').delete().eq('id', newProduct.id)
          setPageError(`Ukuran standar produk belum dapat disimpan: ${templateError.message}`)
          return
        }
      }

      const { data: newVariant, error: variantError } = await supabase
        .from('product_variants')
        .insert({
          product_id: newProduct.id,
          variant_name: variant,
          sku: sku.trim() || null,
          price: numericPrice,
          low_stock_threshold: threshold,
          is_active: true,
        })
        .select('id')
        .single()

      if (variantError || !newVariant) {
        await supabase
          .from('products')
          .delete()
          .eq('id', newProduct.id)

        setPageError(
          `Varian produk gagal dibuat: ${
            variantError?.message ?? 'ID varian tidak ditemukan.'
          }`,
        )
        return
      }

      if (sizeLabels.length > 0) {
        const { error: sizesError } = await supabase.from('product_variant_sizes').insert(
          sizeLabels.map((size_label, index) => ({
            variant_id: newVariant.id,
            size_label,
            stock_quantity: 0,
            low_stock_threshold: threshold,
            is_active: true,
            is_template_size: true,
            sort_order: index,
          })),
        )
        if (sizesError) {
          await supabase.from('products').delete().eq('id', newProduct.id)
          setPageError(`Produk dibatalkan karena pilihan ukuran belum dapat disiapkan: ${sizesError.message}. Periksa migrasi ukuran standar, lalu coba lagi.`)
          return
        }
      }

      if (sizeLabels.length === 0 && stock > 0) {
        const { error: stockError } = await supabase.rpc(
          'restock_variant',
          {
            p_variant_id: newVariant.id,
            p_quantity: stock,
            p_note: 'Stok awal saat produk dibuat',
          },
        )

        if (stockError) {
          setPageError(
            `Produk berhasil dibuat, tetapi stok awal belum masuk: ${stockError.message}. Gunakan menu restock setelah daftar diperbarui.`,
          )
          setReloadKey((key) => key + 1)
          return
        }
      }

      setProductName('')
      setCategoryId('')
      setDescription('')
      setNewProductBestSellerMotifCount('1')
      setVariantName('Default')
      setSku('')
      setPrice('')
      setInitialStock('0')
      setMinimumStock('5')
      setNewProductSizes([])
      setNewProductSizeDraft('')

      setMessage(`Produk "${name}" berhasil ditambahkan.`)
      setReloadKey((key) => key + 1)
    } catch (error) {
      console.error('Gagal membuat produk:', error)
      setPageError(
        'Produk belum berhasil dibuat. Periksa koneksi dan izin database.',
      )
    } finally {
      setSavingProduct(false)
    }
  }

  async function handleRestock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!restockTarget) return

    setMessage('')
    setPageError('')

    const quantity = Number(restockQuantity)

    if (!Number.isInteger(quantity) || quantity <= 0) {
      setPageError('Jumlah restock harus berupa bilangan bulat lebih dari 0.')
      return
    }

    setSavingRestock(true)

    try {
      const { data, error } = await supabase.rpc('restock_variant', {
        p_variant_id: restockTarget.id,
        p_quantity: quantity,
        p_note: restockNote.trim() || null,
      })

      if (error) {
        setPageError(`Restock gagal: ${error.message}`)
        return
      }

      setMessage(
        `Restock berhasil. Stok baru untuk "${restockTarget.variant_name}": ${data}.`,
      )
      setRestockTarget(null)
      setRestockQuantity('1')
      setRestockNote('')
      setReloadKey((key) => key + 1)
    } catch (error) {
      console.error('Restock gagal:', error)
      setPageError('Restock gagal. Silakan periksa koneksi dan coba lagi.')
    } finally {
      setSavingRestock(false)
    }
  }

  
async function handlePhotoUpload(
  event: FormEvent<HTMLFormElement>,
) {
  event.preventDefault()

  if (!photoTarget || !photoFile) {
    setPageError('Pilih foto yang akan diunggah.')
    return
  }

  const allowedTypes = [
    'image/jpeg',
    'image/png',
    'image/webp',
  ]

  if (!allowedTypes.includes(photoFile.type)) {
    setPageError('Format foto harus JPEG, PNG, atau WebP.')
    return
  }

  if (photoFile.size > MAX_SOURCE_IMAGE_BYTES) {
    setPageError('Ukuran foto asli maksimal 15 MB. Foto akan otomatis diperkecil dan diubah menjadi WebP saat diunggah.')
    return
  }

  setSavingPhoto(true)
  setPageError('')
  setMessage('')

  try {
    const optimizedPhoto = await convertAdminImageToWebp(photoFile)
    const storagePath = `${photoTarget.id}/${crypto.randomUUID()}.webp`

    const { error: uploadError } = await supabase.storage
      .from('product-images')
      .upload(storagePath, optimizedPhoto, {
        contentType: 'image/webp',
        cacheControl: '31536000',
        upsert: false,
      })

    if (uploadError) {
      setPageError(`Upload foto gagal: ${uploadError.message}`)
      return
    }

    const { data: existingImages, error: existingError } =
      await supabase
        .from('product_images')
        .select('id, sort_order')
        .eq('product_id', photoTarget.id)
        .order('sort_order', { ascending: false })
        .limit(1)

    if (existingError) {
      await supabase.storage
        .from('product-images')
        .remove([storagePath])

      setPageError(
        `Gagal memeriksa foto produk: ${existingError.message}`,
      )
      return
    }

    const isFirstImage = !existingImages?.length
    const nextSortOrder = isFirstImage
      ? 0
      : Number(existingImages[0].sort_order) + 1

    const { error: insertError } = await supabase
      .from('product_images')
      .insert({
        product_id: photoTarget.id,
        storage_path: storagePath,
        alt_text: photoAlt.trim() || photoTarget.name,
        is_primary: isFirstImage,
        sort_order: nextSortOrder,
      })

    if (insertError) {
      await supabase.storage
        .from('product-images')
        .remove([storagePath])

      setPageError(
        `Foto terunggah, tetapi pencatatan gagal: ${insertError.message}`,
      )
      return
    }

    setMessage(`Foto untuk "${photoTarget.name}" berhasil diunggah dan dioptimalkan ke WebP.`)
    setPhotoTarget(null)
    setPhotoFile(null)
    setPhotoAlt('')
    setReloadKey((key) => key + 1)
  } catch (error) {
    console.error('Upload foto gagal:', error)
    setPageError(error instanceof Error ? error.message : 'Upload foto gagal. Silakan coba kembali.')
  } finally {
    setSavingPhoto(false)
  }
}


  function startProductEdit(product: Product) {
    setEditingProduct(product)
    setEditProductName(product.name)
    setEditCategoryId(product.category_id || '')
    setEditDescription(product.description || '')
    setEditProductBestSellerMotifCount(String(product.best_seller_motif_badge_count ?? 1))
    const activeTemplateLabels = product.sizeTemplates
      .filter((size) => size.is_active)
      .sort((a, b) => a.sort_order - b.sort_order)
      .map((size) => size.size_label)
    const fallbackTemplateLabels = product.variants
      .flatMap((variant) => variant.sizes ?? [])
      .filter((size) => size.is_active && size.is_template_size)
      .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
      .map((size) => size.size_label)
    const initialTemplateLabels = activeTemplateLabels.length > 0
      ? activeTemplateLabels
      : [...new Set(fallbackTemplateLabels)]
    setEditProductSizes(initialTemplateLabels)
    setEditProductSizeDraft('')
    setEditProductActive(product.is_active)
    setEditingVariant(null)
    setAddVariantTarget(null)
    setRestockTarget(null)
    setPageError('')
    setMessage('')
  }

  async function handleArchiveProduct(product: Product) {
    if (!product.is_active) {
      setMessage(`Produk "${product.name}" sudah nonaktif. Gunakan Edit Produk untuk mengaktifkannya kembali.`)
      return
    }

    const confirmed = await showAppConfirm({
      title: 'Sembunyikan produk dari katalog?',
      description: 'Produk tidak dihapus permanen. Riwayat transaksi, detail penjualan, dan pergerakan stok tetap disimpan. Produk dapat diaktifkan lagi lewat Edit Produk.',
      details: [`Produk: ${product.name}`],
      tone: 'warning',
      icon: 'archive',
      confirmLabel: 'Sembunyikan produk',
      cancelLabel: 'Batal',
    })
    if (!confirmed) return

    setPageError('')
    setMessage('')
    try {
      const { data, error } = await supabase
        .from('products')
        .update({ is_active: false })
        .eq('id', product.id)
        .select('id')
        .maybeSingle()

      if (error || !data) {
        setPageError(`Produk belum berhasil diarsipkan: ${error?.message || 'Izin database menolak perubahan.'}`)
        return
      }

      setMessage(`"${product.name}" disembunyikan dari katalog. Riwayat penjualannya tetap tersimpan.`)
      setEditingProduct(null)
      setReloadKey((key) => key + 1)
    } catch (error) {
      console.error('Gagal mengarsipkan produk:', error)
      setPageError('Produk belum berhasil diarsipkan. Silakan coba kembali.')
    }
  }

  async function handleUpdateProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!editingProduct) return

    const name = editProductName.trim()
    const slug = slugify(name)
    const bestSellerMotifCount = Number(editProductBestSellerMotifCount)
    const sizeLabels = editProductSizes
    if (!name || !slug) {
      setPageError('Nama produk wajib diisi dengan benar.')
      return
    }
    if (!Number.isInteger(bestSellerMotifCount) || bestSellerMotifCount < 1 || bestSellerMotifCount > 10) {
      setPageError('Jumlah label motif Best Seller harus berupa bilangan bulat dari 1 sampai 10.')
      return
    }
    if (sizeLabels.length > 30) {
      setPageError('Maksimal 30 ukuran standar untuk satu produk.')
      return
    }

    setSavingProductEdit(true)
    setPageError('')
    setMessage('')

    try {
      const { data, error } = await supabase
        .from('products')
        .update({
          name,
          slug,
          category_id: editCategoryId || null,
          description: editDescription.trim() || null,
          is_active: editProductActive,
          best_seller_motif_badge_count: bestSellerMotifCount,
        })
        .eq('id', editingProduct.id)
        .select('id')
        .maybeSingle()

      if (error || !data) {
        setPageError(
          `Perubahan produk gagal disimpan: ${error?.message || 'Data tidak berubah atau izin database menolak perubahan.'}`,
        )
        return
      }

      try {
        await saveProductSizeTemplatesDirect(editingProduct.id, sizeLabels)
      } catch (sizeSaveError) {
        const reason = sizeSaveError instanceof Error ? sizeSaveError.message : 'Kesalahan penyimpanan ukuran tidak diketahui.'
        setPageError(`Detail produk berhasil disimpan, tetapi ukuran standar belum selesai disinkronkan: ${reason}`)
        setReloadKey((key) => key + 1)
        return
      }

      setMessage(`Produk "${name}" dan ${sizeLabels.length} ukuran standar berhasil disimpan untuk semua motif.`)
      setEditingProduct(null)
      setReloadKey((key) => key + 1)
    } catch (error) {
      console.error('Gagal mengubah produk:', error)
      setPageError('Perubahan produk gagal disimpan. Silakan coba kembali.')
    } finally {
      setSavingProductEdit(false)
    }
  }

  function startVariantEdit(variant: ProductVariant) {
    setEditingVariant(variant)
    setEditVariantName(variant.variant_name)
    setEditVariantSku(variant.sku || '')
    setEditVariantPrice(String(variant.price))
    setEditVariantMinimumStock(String(variant.low_stock_threshold))
    setEditVariantImageFile(null)
    setEditVariantActive(variant.is_active)
    setRestockTarget(null)
    setAddVariantTarget(null)
    setPageError('')
    setMessage('')
  }

  async function handleUpdateVariant(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!editingVariant) return

    const name = editVariantName.trim()
    const numericPrice = Number(editVariantPrice)
    const threshold = Number(editVariantMinimumStock)

    if (
      !name ||
      editVariantPrice.trim() === '' ||
      !Number.isFinite(numericPrice) ||
      numericPrice < 0 ||
      !Number.isInteger(threshold) ||
      threshold < 0
    ) {
      setPageError('Periksa nama varian, harga, dan batas minimum stok.')
      return
    }

    if (editVariantImageFile && !getVariantImageExtension(editVariantImageFile)) {
      setPageError('Format foto motif harus JPEG, PNG, atau WebP.')
      return
    }
    if (editVariantImageFile && editVariantImageFile.size > MAX_SOURCE_IMAGE_BYTES) {
      setPageError('Ukuran foto asli maksimal 15 MB. Foto akan otomatis diproses menjadi WebP.')
      return
    }

    setSavingVariantEdit(true)
    setPageError('')
    setMessage('')

    let uploadedPath: string | null = null

    try {
      if (editVariantImageFile) {
        const uploaded = await uploadVariantImage(
          editVariantImageFile,
          editingVariant.product_id,
          editingVariant.id,
        )
        if (uploaded.error || !uploaded.path) {
          setPageError(`Foto motif gagal diunggah: ${uploaded.error || 'Lokasi file tidak ditemukan.'}`)
          return
        }
        uploadedPath = uploaded.path
      }

      const updatePayload = {
        variant_name: name,
        sku: editVariantSku.trim() || null,
        price: numericPrice,
        low_stock_threshold: threshold,
        is_active: editVariantActive,
        ...(uploadedPath ? { variant_image_path: uploadedPath } : {}),
      }

      const { data, error } = await supabase
        .from('product_variants')
        .update(updatePayload)
        .eq('id', editingVariant.id)
        .select('id')
        .maybeSingle()

      if (error || !data) {
        if (uploadedPath) {
          await supabase.storage.from('product-images').remove([uploadedPath])
        }
        setPageError(
          `Perubahan varian gagal disimpan: ${error?.message || 'Data tidak berubah atau izin database menolak perubahan.'}`,
        )
        return
      }

      if (uploadedPath && editingVariant.variant_image_path && editingVariant.variant_image_path !== uploadedPath) {
        const cleanup = await removeProductImageIfUnreferenced(editingVariant.variant_image_path)
        if (cleanup.status === 'error') {
          console.warn('Foto motif lama belum dapat dibersihkan:', cleanup.error)
          setPageError(`Foto baru berhasil dipasang, tetapi file foto lama belum berhasil dibersihkan: ${cleanup.error}`)
        }
      }

      setMessage(
        uploadedPath
          ? `Varian "${name}" dan foto motif WebP berhasil diperbarui.`
          : `Varian "${name}" berhasil diperbarui.`,
      )
      setEditingVariant(null)
      setEditVariantImageFile(null)
      setReloadKey((key) => key + 1)
    } catch (error) {
      if (uploadedPath) {
        await supabase.storage.from('product-images').remove([uploadedPath])
      }
      console.error('Gagal mengubah varian:', error)
      setPageError('Perubahan varian gagal disimpan. Silakan coba kembali.')
    } finally {
      setSavingVariantEdit(false)
    }
  }

  async function handleAddVariant(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!addVariantTarget) return

    const name = newVariantName.trim()
    const numericPrice = Number(newVariantPrice)
    const threshold = Number(newVariantMinimumStock)

    if (
      !name ||
      newVariantPrice.trim() === '' ||
      !Number.isFinite(numericPrice) ||
      numericPrice < 0 ||
      !Number.isInteger(threshold) ||
      threshold < 0
    ) {
      setPageError('Periksa nama motif, harga, dan batas minimum stok.')
      return
    }

    if (newVariantImageFile && !getVariantImageExtension(newVariantImageFile)) {
      setPageError('Format foto motif harus JPEG, PNG, atau WebP.')
      return
    }
    if (newVariantImageFile && newVariantImageFile.size > MAX_SOURCE_IMAGE_BYTES) {
      setPageError('Ukuran foto asli maksimal 15 MB. Foto akan otomatis diproses menjadi WebP.')
      return
    }

    setSavingVariantAdd(true)
    setPageError('')
    setMessage('')

    let uploadedPath: string | null = null
    let createdVariantId: string | null = null

    try {
      const { data: newVariant, error } = await supabase
        .from('product_variants')
        .insert({
          product_id: addVariantTarget.id,
          variant_name: name,
          sku: newVariantSku.trim() || null,
          price: numericPrice,
          stock_quantity: 0,
          low_stock_threshold: threshold,
          is_active: true,
        })
        .select('id')
        .single()

      if (error || !newVariant) {
        setPageError(`Varian baru gagal ditambahkan: ${error?.message || 'ID varian tidak ditemukan.'}`)
        return
      }
      createdVariantId = newVariant.id

      const inheritedSizes = (addVariantTarget.sizeTemplates ?? []).filter((size) => size.is_active)
      if (inheritedSizes.length > 0) {
        const { error: sizesError } = await supabase.from('product_variant_sizes').insert(
          inheritedSizes.map((size) => ({
            variant_id: newVariant.id,
            size_label: size.size_label,
            stock_quantity: 0,
            low_stock_threshold: threshold,
            is_active: true,
            is_template_size: true,
            sort_order: size.sort_order,
          })),
        )
        if (sizesError) {
          await supabase.from('product_variants').delete().eq('id', newVariant.id)
          setPageError(`Motif dibatalkan karena ukuran standar belum dapat disiapkan: ${sizesError.message}. Periksa migrasi ukuran standar, lalu coba lagi.`)
          setAddVariantTarget(null)
          setReloadKey((key) => key + 1)
          return
        }
      }

      if (newVariantImageFile) {
        const uploaded = await uploadVariantImage(
          newVariantImageFile,
          addVariantTarget.id,
          newVariant.id,
        )
        if (uploaded.error || !uploaded.path) {
          setPageError(`Varian sudah dibuat dengan stok 0, tetapi foto motif gagal diunggah: ${uploaded.error || 'Lokasi file tidak ditemukan.'} Buka Edit Varian untuk mencoba mengunggah foto lagi.`)
          setAddVariantTarget(null)
          setNewVariantName('')
          setNewVariantSku('')
          setNewVariantPrice('')
          setNewVariantMinimumStock('5')
          setNewVariantImageFile(null)
          setReloadKey((key) => key + 1)
          return
        }
        uploadedPath = uploaded.path

        const { error: imageSaveError } = await supabase
          .from('product_variants')
          .update({ variant_image_path: uploadedPath })
          .eq('id', newVariant.id)

        if (imageSaveError) {
          await supabase.storage.from('product-images').remove([uploadedPath])
          uploadedPath = null
          setPageError(`Varian sudah dibuat, tetapi foto motif belum tersimpan: ${imageSaveError.message}. Buka Edit Varian untuk mencoba lagi.`)
          setAddVariantTarget(null)
          setNewVariantName('')
          setNewVariantSku('')
          setNewVariantPrice('')
          setNewVariantMinimumStock('5')
          setNewVariantImageFile(null)
          setReloadKey((key) => key + 1)
          return
        }
      }

      setMessage(
        newVariantImageFile
          ? `Varian "${name}" dan foto motif WebP berhasil ditambahkan. Stok awal 0; gunakan Restock untuk menambah stok.`
          : `Varian "${name}" berhasil ditambahkan dengan stok awal 0.`,
      )
      setAddVariantTarget(null)
      setNewVariantName('')
      setNewVariantSku('')
      setNewVariantPrice('')
      setNewVariantMinimumStock('5')
      setNewVariantImageFile(null)
      setReloadKey((key) => key + 1)
    } catch (error) {
      if (uploadedPath) {
        await supabase.storage.from('product-images').remove([uploadedPath])
      }
      console.error('Gagal menambah varian:', error)
      setPageError(
        createdVariantId
          ? 'Varian sudah dibuat, tetapi proses foto belum selesai. Muat ulang halaman dan periksa varian tersebut.'
          : 'Varian baru gagal ditambahkan. Silakan coba kembali.',
      )
      if (createdVariantId) {
        setAddVariantTarget(null)
        setNewVariantName('')
        setNewVariantSku('')
        setNewVariantPrice('')
        setNewVariantMinimumStock('5')
        setNewVariantImageFile(null)
        setReloadKey((key) => key + 1)
      }
    } finally {
      setSavingVariantAdd(false)
    }
  }

  async function handleDeletePhoto(product: Product, image: ProductImage) {
    const confirmed = await showAppConfirm({
      title: 'Hapus foto produk?',
      description: 'Foto ini akan dihapus dari galeri produk dan tindakan ini tidak dapat dibatalkan.',
      details: [`Produk: ${product.name}`],
      tone: 'danger',
      icon: 'trash',
      confirmLabel: 'Hapus foto',
      cancelLabel: 'Jangan hapus',
    })
    if (!confirmed) return

    setDeletingPhotoId(image.id)
    setPageError('')
    setMessage('')

    try {
      const { data: deletedRows, error: deleteError } = await supabase
        .from('product_images')
        .delete()
        .eq('id', image.id)
        .select('id')

      if (deleteError || !deletedRows?.length) {
        setPageError(
          `Foto belum berhasil dihapus: ${deleteError?.message || 'Database tidak menghapus baris foto. Periksa izin admin.'}`,
        )
        return
      }

      const problems: string[] = []
      if (image.is_primary) {
        const nextPrimary = [...product.images]
          .filter((candidate) => candidate.id !== image.id)
          .sort((a, b) => a.sort_order - b.sort_order)[0]

        if (nextPrimary) {
          const { error: primaryError } = await supabase
            .from('product_images')
            .update({ is_primary: true })
            .eq('id', nextPrimary.id)
          if (primaryError) {
            problems.push('Foto utama pengganti belum dapat ditetapkan.')
          }
        }
      }

      const cleanup = await removeProductImageIfUnreferenced(image.storage_path)
      if (cleanup.status === 'error') {
        problems.push(`Referensi foto terhapus, tetapi file fisik belum dapat dibersihkan: ${cleanup.error}`)
      }

      setMessage(`Foto produk "${product.name}" dihapus dari katalog.`)
      if (problems.length) setPageError(problems.join(' '))
      setReloadKey((key) => key + 1)
    } catch (error) {
      console.error('Gagal menghapus foto produk:', error)
      setPageError('Foto belum berhasil dihapus. Silakan coba kembali.')
    } finally {
      setDeletingPhotoId(null)
    }
  }



  async function handleLogout() {
    const { error } = await supabase.auth.signOut()

    if (error) {
      setPageError('Gagal keluar. Silakan coba kembali.')
      return
    }

    navigate('/admin/login', { replace: true })
  }

  // Peringatan dihitung dari stok saat ini dan batas minimum per varian.
  // Hanya produk dan varian aktif yang ditampilkan.
  const getVariantAvailableStock = (variant: ProductVariant) => {
    const allSizes = variant.sizes ?? []
    return allSizes.length > 0
      ? allSizes.filter((size) => size.is_active).reduce((total, size) => total + Number(size.stock_quantity || 0), 0)
      : Number(variant.stock_quantity || 0)
  }

  const stockAlerts = products
    .filter((product) => product.is_active)
    .flatMap((product) =>
      product.variants
        .filter((variant) => variant.is_active)
        .map((variant) => ({
          productName: product.name,
          variantName: variant.variant_name,
          sku: variant.sku,
          stock: getVariantAvailableStock(variant),
          threshold: Number(variant.low_stock_threshold),
        }))
        .filter((variant) => variant.stock <= variant.threshold),
    )
    .sort((a, b) => a.stock - b.stock || a.productName.localeCompare(b.productName, 'id'))

  const outOfStockCount = stockAlerts.filter((item) => item.stock <= 0).length
  const lowStockCount = stockAlerts.filter((item) => item.stock > 0).length
  const normalizedProductSearch = productSearch.trim().toLocaleLowerCase('id-ID')
  const filteredProducts = !normalizedProductSearch
    ? products
    : products.filter((product) => {
        const categoryName = categories.find((category) => category.id === product.category_id)?.name ?? ''
        const searchableText = [
          product.name,
          product.description ?? '',
          product.slug,
          categoryName,
          ...product.variants.flatMap((variant) => [variant.variant_name, variant.sku ?? '']),
        ].join(' ').toLocaleLowerCase('id-ID')
        return searchableText.includes(normalizedProductSearch)
      })

  return (
    <main className="admin-shell">
      <AdminSidebar activeItem="products" onLogout={handleLogout} />

      <section className="admin-main">
        <header className="admin-topbar">
          <div>
            <p className="admin-eyebrow">MANAJEMEN TOKO</p>
            <h1>Produk & Stok</h1>
          </div>
          <Link className="admin-back-link" to="/admin/dashboard">
            ← Kembali ke dashboard
          </Link>
        </header>

        {message && (
          <div className="admin-data-success" role="status">
            {message}
          </div>
        )}

        {pageError && (
          <div className="admin-data-warning" role="alert">
            {pageError}
          </div>
        )}

        <section className="admin-stock-alert-panel" aria-label="Peringatan stok">
          <div className="admin-stock-alert-header">
            <div>
              <p className="admin-eyebrow">PERHATIAN STOK</p>
              <h2>Notifikasi stok</h2>
              <p className="admin-stock-alert-description">
                Peringatan berdasarkan stok varian aktif dan batas minimum yang ditetapkan.
              </p>
            </div>
            <div className="admin-stock-alert-counts" aria-label="Jumlah peringatan stok">
              <span className="admin-stock-alert-badge is-empty">{outOfStockCount} habis</span>
              <span className="admin-stock-alert-badge is-low">{lowStockCount} menipis</span>
              {!loading && stockAlerts.length > 0 && (
                <button
                  type="button"
                  className="admin-expand-toggle admin-expand-toggle-compact"
                  aria-expanded={showStockAlerts}
                  aria-controls="admin-stock-alert-detail"
                  onClick={() => setShowStockAlerts((current) => !current)}
                >
                  <span>{showStockAlerts ? 'Tutup Detail' : 'Lihat Detail'}</span>
                  <svg className="admin-expand-chevron" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M5 7.5L10 12.5L15 7.5" />
                  </svg>
                </button>
              )}
            </div>
          </div>

          {loading ? (
            <p className="admin-stock-alert-empty">Memeriksa data stok...</p>
          ) : stockAlerts.length === 0 ? (
            <p className="admin-stock-alert-empty">
              Tidak ada varian aktif yang memerlukan peringatan stok saat ini.
            </p>
          ) : (
            <div
              id="admin-stock-alert-detail"
              className={`admin-expand-panel ${showStockAlerts ? 'is-open' : ''}`}
              aria-hidden={!showStockAlerts}
            >
              <div className="admin-expand-panel-inner">
                <div className="admin-stock-alert-list">
                  {stockAlerts.map((item) => (
                    <div className="admin-stock-alert-row" key={`${item.productName}-${item.variantName}`}>
                      <div className="admin-stock-alert-product">
                        <strong>{item.productName}</strong>
                        <span>{item.variantName}{item.sku ? ` · SKU ${item.sku}` : ''}</span>
                      </div>
                      <span className={`admin-stock-alert-status ${item.stock <= 0 ? 'is-empty' : 'is-low'}`}>
                        {item.stock <= 0 ? 'Stok habis' : 'Stok menipis'}
                      </span>
                      <div className="admin-stock-alert-quantity">
                        <strong>{item.stock} unit</strong>
                        <span>Batas minimum: {item.threshold}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </section>

        <section className="admin-management-card">
          <div className="admin-section-heading">
            <div>
              <p className="admin-eyebrow">AUDIT INVENTARIS</p>
              <h2>Riwayat pergerakan stok</h2>
            </div>
            <button
              type="button"
              className="admin-outline-button"
              onClick={() => setReloadKey((key) => key + 1)}
              disabled={loading}
            >
              Muat ulang
            </button>
          </div>
        
          {historyError ? (
            <div className="admin-data-warning" role="alert">
              {historyError}
            </div>
          ) : stockMovements.length === 0 ? (
            <div className="admin-empty-state">
              <h3>Belum ada riwayat stok.</h3>
              <p>
                Catatan akan muncul setelah admin melakukan restock atau sistem
                mencatat perubahan stok dari transaksi yang valid.
              </p>
            </div>
          ) : (
            <div className="admin-expand-list">
              {stockMovements.map((movement) => {
                const labels = {
                  restock: 'Restock',
                  sale: 'Penjualan',
                  online_reservation: 'Reservasi online',
                  cancellation_return: 'Pengembalian',
                  adjustment: 'Penyesuaian',
                }
                const isExpanded = expandedMovementId === movement.id
                const isPositive = movement.quantity_change > 0

                return (
                  <article className={`admin-expand-item ${isExpanded ? 'is-open' : ''}`} key={movement.id}>
                    <div className="admin-expand-summary">
                      <div className="admin-expand-summary-main">
                        <div className="admin-expand-primary">
                          <div className="admin-expand-title-row">
                            <span className="admin-expand-title">{movement.product_name_snapshot}</span>
                            <span className={`admin-expand-pill ${isPositive ? 'paid' : 'pending'}`}>
                              {labels[movement.movement_type]}
                            </span>
                          </div>
                          <span className="admin-expand-subtitle">
                            {movement.variant_name_snapshot || 'Default'}
                            {movement.size_name_snapshot ? ` · Ukuran ${movement.size_name_snapshot}` : ''}
                          </span>
                        </div>
                        <div className="admin-expand-meta">
                          <span className={`admin-expand-stock-delta ${isPositive ? 'is-positive' : 'is-negative'}`}>
                            {isPositive ? '+' : ''}
                            {movement.quantity_change} unit
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        className="admin-expand-toggle"
                        aria-expanded={isExpanded}
                        aria-controls={`stock-movement-detail-${movement.id}`}
                        onClick={() => setExpandedMovementId((current) => (current === movement.id ? null : movement.id))}
                      >
                        <span>{isExpanded ? 'Tutup Detail' : 'Lihat Detail'}</span>
                        <svg className="admin-expand-chevron" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="M5 7.5L10 12.5L15 7.5" />
                        </svg>
                      </button>
                    </div>

                    <div
                      id={`stock-movement-detail-${movement.id}`}
                      className={`admin-expand-panel ${isExpanded ? 'is-open' : ''}`}
                      aria-hidden={!isExpanded}
                    >
                      <div className="admin-expand-panel-inner">
                        <div className="admin-expand-body">
                          <div className="admin-expand-detail-grid">
                            <div className="admin-expand-detail-field">
                              <span>Waktu</span>
                              <strong>{new Date(movement.created_at).toLocaleString('id-ID')}</strong>
                            </div>
                            <div className="admin-expand-detail-field">
                              <span>Produk</span>
                              <strong>{movement.product_name_snapshot}</strong>
                              <small>
                                {movement.variant_name_snapshot || 'Default'}
                                {movement.size_name_snapshot ? ` · Ukuran ${movement.size_name_snapshot}` : ''}
                              </small>
                            </div>
                            <div className="admin-expand-detail-field">
                              <span>Jenis perubahan</span>
                              <strong>{labels[movement.movement_type]}</strong>
                            </div>
                            <div className="admin-expand-detail-field">
                              <span>Jumlah</span>
                              <strong className={isPositive ? 'stock-change-positive' : 'stock-change-negative'}>
                                {isPositive ? '+' : ''}
                                {movement.quantity_change}
                              </strong>
                            </div>
                            <div className="admin-expand-detail-field is-full">
                              <span>Catatan</span>
                              <strong>{movement.note || '—'}</strong>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </article>
                )
              })}
            </div>
          )}
        </section>

        <section className="admin-management-card">
          <p className="admin-eyebrow">KATEGORI</p>
          <h2>Tambah kategori produk</h2>
          <form className="admin-inline-form" onSubmit={handleAddCategory}>
            <label className="admin-field">
              <span>Nama kategori</span>
              <input
                value={categoryName}
                onChange={(event) => setCategoryName(event.target.value)}
                placeholder="Kain Batik"
                required
              />
            </label>
            <button
              type="submit"
              className="admin-action-button"
              disabled={savingCategory}
            >
              {savingCategory ? 'Menyimpan...' : 'Tambah Kategori'}
            </button>
          </form>

          <div className="admin-category-tags">
            {categories.length === 0 ? (
              <p className="admin-empty-note">
                Belum ada kategori. Tambahkan kategori pertama di atas.
              </p>
            ) : (
              categories.map((category) => (
                <span className="admin-category-tag" key={category.id}>
                  {category.name}
                </span>
              ))
            )}
          </div>
        </section>

        <section className="admin-management-card">
          <p className="admin-eyebrow">KATALOG</p>
          <h2>Tambah produk</h2>
          <p className="admin-section-description">
            Saat membuat produk, isi bagian Ukuran Standar Produk di bawah untuk menetapkan ukuran yang dipakai semua motif. Produk yang sudah ada bisa diubah melalui tombol Edit Produk. Stok tetap berbeda untuk setiap ukuran pada setiap motif.
          </p>

          <form className="admin-product-form" onSubmit={handleAddProduct}>
            <label className="admin-field">
              <span>Nama produk *</span>
              <input
                value={productName}
                onChange={(event) => setProductName(event.target.value)}
                placeholder="Nama produk batik"
                required
              />
            </label>

            <label className="admin-field">
              <span>Kategori</span>
              <select
                value={categoryId}
                onChange={(event) => setCategoryId(event.target.value)}
              >
                <option value="">Tanpa kategori</option>
                {categories
                  .filter((category) => category.is_active)
                  .map((category) => (
                    <option value={category.id} key={category.id}>
                      {category.name}
                    </option>
                  ))}
              </select>
            </label>

            <label className="admin-field">
              <span>Nama varian / motif *</span>
              <input
                value={variantName}
                onChange={(event) => setVariantName(event.target.value)}
                placeholder="Default, Parang, ukuran..."
                required
              />
            </label>

            <label className="admin-field">
              <span>SKU (opsional)</span>
              <input
                value={sku}
                onChange={(event) => setSku(event.target.value)}
                placeholder="Kode barang"
              />
            </label>

            <label className="admin-field">
              <span>Harga (rupiah) *</span>
              <input
                type="number"
                min="0"
                step="1"
                value={price}
                onChange={(event) => setPrice(event.target.value)}
                placeholder="150000"
                required
              />
            </label>

            <label className="admin-field">
              <span>Stok awal motif (jika tanpa pilihan ukuran)</span>
              <input
                type="number"
                min="0"
                step="1"
                value={initialStock}
                onChange={(event) => setInitialStock(event.target.value)}
                required
                disabled={newProductSizes.length > 0}
              />
              <small>Isi stok di sini hanya bila produk tidak menggunakan pilihan ukuran.</small>
            </label>
            <div className="admin-product-size-template-editor admin-field-full">
              <div className="admin-product-size-template-editor-copy">
                <strong>Ukuran standar produk</strong>
                <p>Tambahkan ukuran satu per satu. Semua motif pada produk ini akan mendapat daftar ukuran yang sama, sedangkan stok tiap ukuran tetap diatur terpisah pada masing-masing motif.</p>
              </div>
              <div className="admin-size-template-controls">
                <div className="admin-size-template-add-row">
                  <label className="admin-field">
                    <span>Nama ukuran</span>
                    <input
                      value={newProductSizeDraft}
                      onChange={(event) => setNewProductSizeDraft(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') {
                          event.preventDefault()
                          handleAddNewProductSize()
                        }
                      }}
                      placeholder="Misalnya: M atau 2,1 meter"
                      maxLength={40}
                    />
                  </label>
                  <button className="admin-size-template-add-button" type="button" onClick={handleAddNewProductSize}>
                    <span aria-hidden="true">+</span> Tambah ukuran
                  </button>
                </div>
                <div className="admin-size-template-chip-list" aria-live="polite">
                  {newProductSizes.length > 0 ? newProductSizes.map((size) => (
                    <span className="admin-size-template-chip" key={size}>
                      <strong>{size}</strong>
                      <button type="button" onClick={() => setNewProductSizes((current) => current.filter((item) => item !== size))} aria-label={`Hapus ukuran ${size}`} title={`Hapus ${size}`}>×</button>
                    </span>
                  )) : (
                    <small>Belum ada ukuran standar. Tambahkan ukuran satu per satu menggunakan tombol di atas.</small>
                  )}
                </div>
                <small>Ukuran yang ditambahkan akan dibuat pada semua motif dengan stok awal 0. Kamu bisa menambahkan ukuran khusus pada motif tertentu nanti.</small>
              </div>
            </div>

            <label className="admin-field">
              <span>Batas minimum stok</span>
              <input
                type="number"
                min="0"
                step="1"
                value={minimumStock}
                onChange={(event) => setMinimumStock(event.target.value)}
                required
              />
            </label>

            <label className="admin-field">
              <span>Jumlah motif berlabel BEST SELLER</span>
              <input
                type="number"
                min="1"
                max="10"
                step="1"
                value={newProductBestSellerMotifCount}
                onChange={(event) => setNewProductBestSellerMotifCount(event.target.value)}
                required
              />
              <small>Pengaturan ini khusus untuk produk ini. Label hanya tampil pada motif yang sudah terjual minimal 1 unit.</small>
            </label>

            <label className="admin-field admin-field-full">
              <span>Deskripsi produk</span>
              <textarea
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                placeholder="Informasi produk (opsional)"
                rows={3}
              />
            </label>

            <div className="admin-field-full">
              <button
                className="admin-action-button"
                type="submit"
                disabled={savingProduct}
              >
                {savingProduct ? 'Menyimpan produk...' : 'Simpan Produk'}
              </button>
            </div>
          </form>
        </section>

        <section className="admin-management-card">
          <div className="admin-section-heading">
            <div>
              <p className="admin-eyebrow">INVENTARIS</p>
              <h2>Daftar produk dan stok</h2>
            </div>
            <button
              className="admin-outline-button"
              type="button"
              onClick={() => setReloadKey((key) => key + 1)}
              disabled={loading}
            >
              {loading ? 'Memuat...' : 'Muat ulang'}
            </button>
          </div>

          {!loading && products.length > 0 && (
            <div className="admin-search-row">
              <label className="admin-search-field" htmlFor="admin-product-search">
                <span>Cari produk, kategori, motif, atau SKU</span>
                <div className="admin-search-control">
                  <SearchIcon className="admin-search-icon" />
                  <input
                    id="admin-product-search"
                    type="text"
                    value={productSearch}
                    onChange={(event) => setProductSearch(event.target.value)}
                    placeholder="Search produk..."
                    autoComplete="off"
                  />
                  {productSearch && <button type="button" className="admin-search-clear" onClick={() => setProductSearch('')} aria-label="Hapus pencarian">×</button>}
                </div>
              </label>
              <small>{filteredProducts.length} dari {products.length} produk</small>
            </div>
          )}

          {loading ? (
            <p className="admin-empty-note">Memuat data produk...</p>
          ) : products.length === 0 ? (
            <div className="admin-empty-state">
              <h3>Belum ada produk.</h3>
              <p>
                Tambahkan data produk untuk mulai mengelola katalog dan stok.
              </p>
            </div>
          ) : filteredProducts.length === 0 ? (
            <AdminEmptySearchState
              kind="product"
              title="Produk tidak ditemukan"
              description={`Tidak ada produk, kategori, motif, atau SKU yang cocok dengan “${productSearch.trim()}”. Coba kata kunci lain.`}
              onClear={() => setProductSearch('')}
            />
          ) : (
            <div className="admin-expand-list admin-product-list">
              {filteredProducts.map((product) => {
                const category = categories.find(
                  (item) => item.id === product.category_id,
                )
                const isProductExpanded = expandedProductId === product.id
                const totalProductStock = product.variants.reduce(
                  (sum, variant) => sum + getVariantAvailableStock(variant),
                  0,
                )
                const variantPrices = product.variants
                  .map((variant) => Number(variant.price))
                  .filter((value) => Number.isFinite(value))
                const minPrice = variantPrices.length > 0 ? Math.min(...variantPrices) : null
                const maxPrice = variantPrices.length > 0 ? Math.max(...variantPrices) : null
                const priceRangeLabel = minPrice === null
                  ? 'Belum ada harga'
                  : minPrice === maxPrice
                    ? formatRupiah(minPrice)
                    : `${formatRupiah(minPrice)} – ${formatRupiah(maxPrice ?? minPrice)}`

                return (
                  <article
                    className={`admin-expand-item admin-inventory-product ${isProductExpanded ? 'is-open' : ''}`}
                    key={product.id}
                  >
                    <div className="admin-expand-summary">
                      <div className="admin-expand-summary-main">
                        <div className="admin-expand-primary">
                          <div className="admin-expand-title-row">
                            <span className="admin-expand-title">{product.name}</span>
                            <span className="admin-expand-pill neutral">
                              {category?.name || 'Tanpa kategori'}
                            </span>
                            <span className={`admin-expand-pill ${product.is_active ? 'normal' : 'rejected'}`}>
                              {product.is_active ? 'Aktif' : 'Nonaktif'}
                            </span>
                          </div>
                          <span className="admin-expand-subtitle">
                            {product.variants.length} varian · Total stok {totalProductStock} unit
                          </span>
                        </div>
                        <div className="admin-expand-meta">
                          <span className="admin-expand-price">{priceRangeLabel}</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        className="admin-expand-toggle"
                        aria-expanded={isProductExpanded}
                        aria-controls={`product-detail-${product.id}`}
                        onClick={() => setExpandedProductId((current) => (current === product.id ? null : product.id))}
                      >
                        <span>{isProductExpanded ? 'Tutup Detail' : 'Lihat Detail'}</span>
                        <svg className="admin-expand-chevron" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="M5 7.5L10 12.5L15 7.5" />
                        </svg>
                      </button>
                    </div>

                    <div
                      id={`product-detail-${product.id}`}
                      className={`admin-expand-panel ${isProductExpanded ? 'is-open' : ''}`}
                      aria-hidden={!isProductExpanded}
                    >
                      <div className="admin-expand-panel-inner">
                        <div className="admin-expand-body">
                          <div className="admin-inventory-heading">
                            <div className="admin-inventory-product-info">
                              <span className="admin-category-tag">
                                {category?.name || 'Tanpa kategori'}
                              </span>
                              <h3>{product.name}</h3>
                              <p>
                                {product.description || 'Belum ada deskripsi'}
                              </p>
                              <small>Kuota label BEST SELLER: {product.best_seller_motif_badge_count ?? 1} motif</small>
                              {product.sizeTemplates.length > 0 && (
                                <div className="admin-product-size-template-summary">
                                  <span>Ukuran standar produk</span>
                                  <div>{product.sizeTemplates.filter((size) => size.is_active).map((size) => <span key={size.id}>{size.size_label}</span>)}</div>
                                </div>
                              )}
                            </div>

                            <div className="admin-inventory-heading-actions">
                              <span
                                className={`admin-status-pill ${
                                  product.is_active ? 'normal' : 'inactive'
                                }`}
                              >
                                {product.is_active ? 'Aktif' : 'Nonaktif'}
                              </span>
                              <button
                                type="button"
                                className="admin-outline-button"
                                onClick={() => startProductEdit(product)}
                              >
                                Edit Produk
                              </button>
                              {product.is_active && (
                                <button
                                  type="button"
                                  className="admin-outline-button admin-product-archive-button"
                                  onClick={() => void handleArchiveProduct(product)}
                                >
                                  Hapus dari Katalog
                                </button>
                              )}
                            </div>
                          </div>

                    {editingProduct?.id === product.id && (
                      <form
                        className="admin-product-form admin-edit-form"
                        onSubmit={handleUpdateProduct}
                      >
                        <label className="admin-field">
                          <span>Nama produk *</span>
                          <input
                            value={editProductName}
                            onChange={(event) => setEditProductName(event.target.value)}
                            required
                          />
                        </label>
                        <label className="admin-field">
                          <span>Kategori</span>
                          <select
                            value={editCategoryId}
                            onChange={(event) => setEditCategoryId(event.target.value)}
                          >
                            <option value="">Tanpa kategori</option>
                            {categories
                              .filter((item) => item.is_active)
                              .map((item) => (
                                <option key={item.id} value={item.id}>
                                  {item.name}
                                </option>
                              ))}
                          </select>
                        </label>
                        <div className="admin-product-size-template-editor admin-field-full">
                          <div className="admin-product-size-template-editor-copy">
                            <strong>Ukuran standar produk</strong>
                            <p>Tambahkan atau hapus ukuran satu per satu. Perubahan ini diterapkan ke semua motif pada produk, tetapi stok setiap ukuran tetap terpisah pada masing-masing motif.</p>
                          </div>
                          <div className="admin-size-template-controls">
                            <div className="admin-size-template-add-row">
                              <label className="admin-field">
                                <span>Nama ukuran</span>
                                <input
                                  value={editProductSizeDraft}
                                  onChange={(event) => setEditProductSizeDraft(event.target.value)}
                                  onKeyDown={(event) => {
                                    if (event.key === 'Enter') {
                                      event.preventDefault()
                                      handleAddEditProductSize()
                                    }
                                  }}
                                  placeholder="Misalnya: M atau 2,1 meter"
                                  maxLength={40}
                                />
                              </label>
                              <button className="admin-size-template-add-button" type="button" onClick={handleAddEditProductSize}>
                                <span aria-hidden="true">+</span> Tambah ukuran
                              </button>
                            </div>
                            <div className="admin-size-template-chip-list" aria-live="polite">
                              {editProductSizes.length > 0 ? editProductSizes.map((size) => (
                                <span className="admin-size-template-chip" key={size}>
                                  <strong>{size}</strong>
                                  <button type="button" onClick={() => setEditProductSizes((current) => current.filter((item) => item !== size))} aria-label={`Hapus ukuran ${size}`} title={`Hapus ${size}`}>×</button>
                                </span>
                              )) : (
                                <small>Belum ada ukuran standar. Tambahkan ukuran menggunakan tombol di atas.</small>
                              )}
                            </div>
                            <small>Ukuran baru akan otomatis dibuat pada semua motif dengan stok 0. Ukuran yang dihapus hanya bisa dinonaktifkan bila stoknya sudah 0.</small>
                          </div>
                        </div>
                        <label className="admin-field admin-field-full">
                          <span>Deskripsi produk</span>
                          <textarea
                            rows={3}
                            value={editDescription}
                            onChange={(event) => setEditDescription(event.target.value)}
                          />
                        </label>
                        <label className="admin-field">
                          <span>Jumlah motif berlabel BEST SELLER</span>
                          <input
                            type="number"
                            min="1"
                            max="10"
                            step="1"
                            value={editProductBestSellerMotifCount}
                            onChange={(event) => setEditProductBestSellerMotifCount(event.target.value)}
                            required
                          />
                          <small>Atur khusus untuk {product.name}. Hanya motif dengan penjualan minimal 1 unit yang diberi label.</small>
                        </label>
                        <div className="admin-field-full admin-switch-field">
                          <ToggleSwitch
                            label="Produk aktif"
                            description="Aktifkan agar produk tampil dan bisa dibeli pelanggan di katalog."
                            checked={editProductActive}
                            onChange={setEditProductActive}
                          />
                        </div>
                        <div className="admin-form-actions admin-field-full">
                          <button
                            type="button"
                            className="admin-outline-button"
                            onClick={() => setEditingProduct(null)}
                            disabled={savingProductEdit}
                          >
                            Batal
                          </button>
                          <button
                            type="submit"
                            className="admin-action-button"
                            disabled={savingProductEdit}
                          >
                            {savingProductEdit ? 'Menyimpan...' : 'Simpan Perubahan'}
                          </button>
                        </div>
                      </form>
                    )}

                    <div className="admin-product-photo-section">
                      <div className="admin-product-photo-gallery">
                        {product.images.length === 0 ? (
                          <p className="admin-empty-note">Belum ada foto produk.</p>
                        ) : (
                          product.images.map((image) => (
                            <div className="admin-photo-item" key={image.id}>
                              <img
                                src={getProductImageUrl(image.storage_path)}
                                alt={image.alt_text || product.name}
                                loading="lazy"
                              />
                              <div className="admin-photo-item-footer">
                                <span>{image.is_primary ? 'Foto utama' : 'Foto produk'}</span>
                                <button
                                  type="button"
                                  className="admin-photo-delete-button"
                                  disabled={deletingPhotoId === image.id || savingPhoto}
                                  onClick={() => void handleDeletePhoto(product, image)}
                                >
                                  {deletingPhotoId === image.id ? 'Menghapus...' : 'Hapus foto'}
                                </button>
                              </div>
                            </div>
                          ))
                        )}
                      </div>

                      <button
                        type="button"
                        className="admin-outline-button"
                        onClick={() => {
                          setPhotoTarget(product)
                          setPhotoFile(null)
                          setPhotoAlt(product.name)
                          setPageError('')
                          setMessage('')
                          setEditingProduct(null)
                        }}
                      >
                        {product.images.length > 0 ? 'Tambah Foto' : 'Unggah Foto Produk'}
                      </button>
                    </div>

                    {photoTarget?.id === product.id && (
                      <form
                        className="admin-restock-form"
                        onSubmit={handlePhotoUpload}
                      >
                        <h4>Unggah foto — {product.name}</h4>
                        <label className="admin-field">
                          <span>Pilih foto (JPEG, PNG, WebP; foto asli maks. 15 MB, otomatis WebP)</span>
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            onChange={(event) =>
                              setPhotoFile(event.target.files?.[0] ?? null)
                            }
                            required
                          />
                        </label>
                        <label className="admin-field">
                          <span>Deskripsi foto</span>
                          <input
                            value={photoAlt}
                            onChange={(event) => setPhotoAlt(event.target.value)}
                            placeholder="Deskripsi singkat foto"
                          />
                        </label>
                        <div className="admin-form-actions">
                          <button
                            type="button"
                            className="admin-outline-button"
                            onClick={() => {
                              setPhotoTarget(null)
                              setPhotoFile(null)
                            }}
                            disabled={savingPhoto}
                          >
                            Batal
                          </button>
                          <button
                            type="submit"
                            className="admin-action-button"
                            disabled={savingPhoto || !photoFile}
                          >
                            {savingPhoto ? 'Mengunggah...' : 'Unggah Foto'}
                          </button>
                        </div>
                      </form>
                    )}

                    <div className="admin-add-variant-row">
                      <div>
                        <strong>Varian produk</strong>
                        <p>Tambahkan motif atau ukuran sebagai varian terpisah.</p>
                      </div>
                      <button
                        type="button"
                        className="admin-outline-button"
                        onClick={() => {
                          setAddVariantTarget(product)
                          setNewVariantName('')
                          setNewVariantSku('')
                          setNewVariantPrice('')
                          setNewVariantMinimumStock('5')
                          setNewVariantImageFile(null)
                          setEditingVariant(null)
                          setRestockTarget(null)
                          setPageError('')
                          setMessage('')
                        }}
                      >
                        Tambah Varian
                      </button>
                    </div>

                    {addVariantTarget?.id === product.id && (
                      <form
                        className="admin-restock-form"
                        onSubmit={handleAddVariant}
                      >
                        <h4>Tambah varian — {product.name}</h4>
                        <div className="admin-size-template-note">
                          <strong>Ukuran untuk motif ini</strong>
                          {product.sizeTemplates.filter((size) => size.is_active).length > 0 ? (
                            <>
                              <p>Ukuran standar produk akan ditambahkan otomatis dengan stok 0. Kamu cukup mengatur stok masing-masing ukuran setelah motif dibuat.</p>
                              <div className="admin-size-template-chips">{product.sizeTemplates.filter((size) => size.is_active).map((size) => <span key={size.id}>{size.size_label}</span>)}</div>
                            </>
                          ) : (
                            <p>Produk ini belum memiliki ukuran standar. Setelah motif dibuat, kamu bisa menambahkan ukuran khusus pada panel stok motif.</p>
                          )}
                        </div>
                        <div className="admin-product-form">
                          <label className="admin-field">
                            <span>Nama varian / motif *</span>
                            <input
                              value={newVariantName}
                              onChange={(event) => setNewVariantName(event.target.value)}
                              placeholder="Motif Parang / Ukuran L"
                              required
                            />
                          </label>
                          <label className="admin-field">
                            <span>SKU (opsional)</span>
                            <input
                              value={newVariantSku}
                              onChange={(event) => setNewVariantSku(event.target.value)}
                              placeholder="Kode barang"
                            />
                          </label>
                          <label className="admin-field">
                            <span>Harga (rupiah) *</span>
                            <input
                              type="number"
                              min="0"
                              step="1"
                              value={newVariantPrice}
                              onChange={(event) => setNewVariantPrice(event.target.value)}
                              required
                            />
                          </label>
                          <label className="admin-field">
                            <span>Batas minimum stok</span>
                            <input
                              type="number"
                              min="0"
                              step="1"
                              value={newVariantMinimumStock}
                              onChange={(event) => setNewVariantMinimumStock(event.target.value)}
                              required
                            />
                          </label>
                          <label className="admin-field admin-field-full">
                            <span>Foto motif (JPEG, PNG, WebP; foto asli maks. 15 MB, otomatis WebP)</span>
                            <input
                              type="file"
                              accept="image/jpeg,image/png,image/webp"
                              onChange={(event) => setNewVariantImageFile(event.target.files?.[0] ?? null)}
                            />
                            <small className="admin-empty-note">Foto ini akan ditampilkan sebagai pilihan motif di halaman pemesanan pelanggan.</small>
                          </label>
                        </div>
                        <div className="admin-form-actions">
                          <button
                            type="button"
                            className="admin-outline-button"
                            onClick={() => setAddVariantTarget(null)}
                            disabled={savingVariantAdd}
                          >
                            Batal
                          </button>
                          <button
                            type="submit"
                            className="admin-action-button"
                            disabled={savingVariantAdd}
                          >
                            {savingVariantAdd ? 'Menyimpan...' : 'Simpan Varian'}
                          </button>
                        </div>
                      </form>
                    )}

                    {product.variants.length === 0 ? (
                      <p className="admin-empty-note">
                        Produk belum memiliki varian jual.
                      </p>
                    ) : (
                      <div className="admin-expand-nested-list">
                        {product.variants.map((variant) => {
                          const stock = getVariantAvailableStock(variant)
                          const hasSizeConfiguration = (variant.sizes ?? []).length > 0
                          const threshold = Number(
                            variant.low_stock_threshold,
                          )

                          const status =
                            !variant.is_active
                              ? 'Nonaktif'
                              : stock === 0
                                ? 'Habis'
                                : stock <= threshold
                                  ? 'Menipis'
                                  : 'Normal'

                          const isVariantExpanded = expandedVariantId === variant.id
                          const variantPillTone =
                            status === 'Normal'
                              ? 'normal'
                              : status === 'Menipis'
                                ? 'pending'
                                : 'rejected'

                          return (
                            <div
                              className={`admin-expand-nested-item ${isVariantExpanded ? 'is-open' : ''}`}
                              key={variant.id}
                            >
                              <div className="admin-expand-summary">
                                <div className="admin-expand-summary-main">
                                  {variant.variant_image_path ? (
                                    <img
                                      className="admin-expand-thumb"
                                      src={getProductImageUrl(variant.variant_image_path)}
                                      alt={`Foto ${variant.variant_name}`}
                                      loading="lazy"
                                    />
                                  ) : null}
                                  <div className="admin-expand-primary">
                                    <div className="admin-expand-title-row">
                                      <span className="admin-expand-title">{variant.variant_name}</span>
                                      <span className={`admin-expand-pill ${variantPillTone}`}>
                                        {status}
                                      </span>
                                    </div>
                                    <span className="admin-expand-subtitle">
                                      Stok: {stock} unit · Min. {threshold}
                                      {variant.sku ? ` · SKU ${variant.sku}` : ''}
                                    </span>
                                  </div>
                                  <div className="admin-expand-meta">
                                    <span className="admin-expand-price">
                                      {formatRupiah(Number(variant.price))}
                                    </span>
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  className="admin-expand-toggle admin-expand-toggle-compact"
                                  aria-expanded={isVariantExpanded}
                                  aria-controls={`variant-detail-${variant.id}`}
                                  onClick={() => setExpandedVariantId((current) => (current === variant.id ? null : variant.id))}
                                >
                                  <span>{isVariantExpanded ? 'Tutup' : 'Detail'}</span>
                                  <svg className="admin-expand-chevron" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                    <path d="M5 7.5L10 12.5L15 7.5" />
                                  </svg>
                                </button>
                              </div>

                              <div
                                id={`variant-detail-${variant.id}`}
                                className={`admin-expand-panel ${isVariantExpanded ? 'is-open' : ''}`}
                                aria-hidden={!isVariantExpanded}
                              >
                                <div className="admin-expand-panel-inner">
                                  <div className="admin-expand-body">
                                    <div className="admin-variant-row">
                                      <div className="admin-variant-main">
                                        {variant.variant_image_path ? (
                                          <img
                                            className="admin-variant-image-preview"
                                            src={getProductImageUrl(variant.variant_image_path)}
                                            alt={`Foto ${variant.variant_name}`}
                                            loading="lazy"
                                          />
                                        ) : null}
                                        <strong>{variant.variant_name}</strong>
                                        <span>
                                          {variant.sku || 'Tanpa SKU'} ·{' '}
                                          {formatRupiah(Number(variant.price))}
                                        </span>
                                      </div>

                                      <div className="admin-variant-stock">
                                        <strong>{stock}</strong>
                                        <span>{hasSizeConfiguration ? 'total stok ukuran aktif' : 'stok'} · min. {threshold}</span>
                                      </div>

                                      <span
                                        className={`admin-status-pill ${
                                          status === 'Normal'
                                            ? 'normal'
                                            : status === 'Menipis'
                                              ? 'low'
                                              : 'inactive'
                                        }`}
                                      >
                                        {status}
                                      </span>

                                      <div className="admin-variant-actions">
                                        <button
                                          type="button"
                                          className="admin-outline-button"
                                          onClick={() => startVariantEdit(variant)}
                                        >
                                          Edit Varian
                                        </button>
                                        <button
                                          type="button"
                                          className="admin-outline-button"
                                          disabled={!variant.is_active || (variant.sizes ?? []).length > 0}
                                          onClick={() => {
                                            setRestockTarget(variant)
                                            setRestockQuantity('1')
                                            setRestockNote('')
                                            setEditingVariant(null)
                                            setAddVariantTarget(null)
                                            setMessage('')
                                            setPageError('')
                                          }}
                                        >
                                          {(variant.sizes ?? []).length > 0 ? 'Stok per Ukuran' : 'Restock'}
                                        </button>
                                      </div>
                                      {(variant.sizes ?? []).some((size) => size.is_active) && (
                                        <small className="admin-empty-note">Motif ini memakai stok per ukuran. Total di atas adalah jumlah stok seluruh ukuran aktif.</small>
                                      )}

                                      <AdminVariantSizes
                                        variantId={variant.id}
                                        variantName={variant.variant_name}
                                        sizes={variant.sizes ?? []}
                                        legacyStockQuantity={Number(variant.stock_quantity) || 0}
                                        onChanged={() => setReloadKey((key) => key + 1)}
                                      />

                                      {restockTarget?.id === variant.id && (
                                        <form
                                          className="admin-restock-form"
                                          onSubmit={handleRestock}
                                        >
                                          <h4>
                                            Restock: {product.name} —{' '}
                                            {variant.variant_name}
                                          </h4>

                                          <label className="admin-field">
                                            <span>Jumlah tambahan *</span>
                                            <input
                                              type="number"
                                              min="1"
                                              step="1"
                                              value={restockQuantity}
                                              onChange={(event) =>
                                                setRestockQuantity(event.target.value)
                                              }
                                              required
                                            />
                                          </label>

                                          <label className="admin-field">
                                            <span>Catatan (opsional)</span>
                                            <input
                                              value={restockNote}
                                              onChange={(event) =>
                                                setRestockNote(event.target.value)
                                              }
                                              placeholder="stok baru dari pemasok"
                                            />
                                          </label>

                                          <div className="admin-form-actions">
                                            <button
                                              type="button"
                                              className="admin-outline-button"
                                              onClick={() => setRestockTarget(null)}
                                              disabled={savingRestock}
                                            >
                                              Batal
                                            </button>
                                            <button
                                              type="submit"
                                              className="admin-action-button"
                                              disabled={savingRestock}
                                            >
                                              {savingRestock
                                                ? 'Memproses...'
                                                : 'Konfirmasi Restock'}
                                            </button>
                                          </div>
                                        </form>
                                      )}

                                      {editingVariant?.id === variant.id && (
                                        <form
                                          className="admin-restock-form"
                                          onSubmit={handleUpdateVariant}
                                        >
                                          <h4>Edit varian — {product.name}</h4>
                                          <div className="admin-product-form">
                                            <label className="admin-field">
                                              <span>Nama varian / motif *</span>
                                              <input
                                                value={editVariantName}
                                                onChange={(event) => setEditVariantName(event.target.value)}
                                                required
                                              />
                                            </label>
                                            <label className="admin-field">
                                              <span>SKU (opsional)</span>
                                              <input
                                                value={editVariantSku}
                                                onChange={(event) => setEditVariantSku(event.target.value)}
                                              />
                                            </label>
                                            <label className="admin-field">
                                              <span>Harga (rupiah) *</span>
                                              <input
                                                type="number"
                                                min="0"
                                                step="1"
                                                value={editVariantPrice}
                                                onChange={(event) => setEditVariantPrice(event.target.value)}
                                                required
                                              />
                                            </label>
                                            <label className="admin-field">
                                              <span>Batas minimum stok</span>
                                              <input
                                                type="number"
                                                min="0"
                                                step="1"
                                                value={editVariantMinimumStock}
                                                onChange={(event) => setEditVariantMinimumStock(event.target.value)}
                                                required
                                              />
                                            </label>
                                            <label className="admin-field admin-field-full">
                                              <span>Ganti foto motif (opsional)</span>
                                              {editingVariant.variant_image_path ? (
                                                <img
                                                  className="admin-variant-edit-preview"
                                                  src={getProductImageUrl(editingVariant.variant_image_path)}
                                                  alt={`Foto saat ini: ${editingVariant.variant_name}`}
                                                />
                                              ) : (
                                                <small className="admin-empty-note">Belum ada foto untuk motif ini.</small>
                                              )}
                                              <input
                                                type="file"
                                                accept="image/jpeg,image/png,image/webp"
                                                onChange={(event) => setEditVariantImageFile(event.target.files?.[0] ?? null)}
                                              />
                                              <small className="admin-empty-note">Kosongkan jika foto saat ini tidak ingin diubah. Foto asli maks. 15 MB dan otomatis diubah ke WebP.</small>
                                            </label>
                                            <div className="admin-field-full admin-switch-field">
                                              <ToggleSwitch
                                                label="Varian aktif"
                                                description="Aktifkan agar motif ini dapat dipilih dan dipesan pelanggan."
                                                checked={editVariantActive}
                                                onChange={setEditVariantActive}
                                              />
                                            </div>
                                          </div>
                                          <p className="admin-empty-note">
                                            Jumlah stok tidak diedit di sini agar perubahan stok tetap tercatat di riwayat inventaris. Gunakan Restock untuk menambah stok.
                                          </p>
                                          <div className="admin-form-actions">
                                            <button
                                              type="button"
                                              className="admin-outline-button"
                                              onClick={() => { setEditingVariant(null); setEditVariantImageFile(null) }}
                                              disabled={savingVariantEdit}
                                            >
                                              Batal
                                            </button>
                                            <button
                                              type="submit"
                                              className="admin-action-button"
                                              disabled={savingVariantEdit}
                                            >
                                              {savingVariantEdit ? 'Menyimpan...' : 'Simpan Perubahan'}
                                            </button>
                                          </div>
                                        </form>
                                      )}
                                    </div>
                                  </div>
                                </div>
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    )}
                        </div>
                      </div>
                    </div>
                  </article>
                )
              })}
            </div>
          )}
        </section>
      </section>
    </main>
  )
}
