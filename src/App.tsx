
import AdminTransactionsPage from './pages/admin/AdminTransactionsPage'
import AdminProductsStockPage from './pages/admin/AdminProductsStockPage'
import AdminLoginPage from './pages/admin/AdminLoginPage'
import AdminDashboardPage from './pages/admin/AdminDashboardPage'
import AdminOnlineOrdersPage from './pages/admin/AdminOnlineOrdersPage'
import AdminReportsPage from './pages/admin/AdminReportsPage'
import AdminSettingsPage from './pages/admin/AdminSettingsPage'
import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import {
  BrowserRouter,
  Link,
  NavLink,
  Route,
  Routes,
  useSearchParams,
  useNavigate,
} from 'react-router-dom'
import './App.css'
import './Checkout.css'
import './OrderEmptyBackground.css'
import { createOnlineOrder, type CreatedOnlineOrder, type OnlinePaymentMethod } from './lib/checkout'
import { fetchOnlineOrderStatus, submitOnlinePaymentProof, type OnlineOrderStatus } from './lib/orderTracking'
import { DEFAULT_PUBLIC_BUSINESS_PROFILE, fetchPublicBusinessProfile } from './lib/storeSettings'


import {
  fetchPublicProductById,
  fetchPublicProducts,
  getProductImageUrl,
  type CatalogProduct,
} from './lib/catalog'

type SavedCustomerOrder = {
  order_number: string
  customer_access_token: string
  created_at: string
}

const CUSTOMER_ORDERS_STORAGE_KEY = 'ononan-batik-saved-orders-v1'

function readSavedCustomerOrders(): SavedCustomerOrder[] {
  try {
    const raw = window.localStorage.getItem(CUSTOMER_ORDERS_STORAGE_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter((item): item is SavedCustomerOrder =>
      Boolean(
        item &&
        typeof item === 'object' &&
        typeof item.order_number === 'string' &&
        typeof item.customer_access_token === 'string' &&
        /^[0-9a-f-]{36}$/i.test(item.customer_access_token) &&
        typeof item.created_at === 'string',
      ),
    ).slice(0, 30)
  } catch {
    return []
  }
}

function rememberCustomerOrder(orderNumber: string, accessToken: string, createdAt?: string) {
  try {
    if (!orderNumber || !/^[0-9a-f-]{36}$/i.test(accessToken)) return
    const existing = readSavedCustomerOrders().filter((item) => item.order_number !== orderNumber)
    const next: SavedCustomerOrder[] = [
      { order_number: orderNumber, customer_access_token: accessToken, created_at: createdAt || new Date().toISOString() },
      ...existing,
    ].slice(0, 30)
    window.localStorage.setItem(CUSTOMER_ORDERS_STORAGE_KEY, JSON.stringify(next))
  } catch (error) {
    // Local history is a convenience only; checkout must still succeed if browser storage is unavailable.
    console.warn('Riwayat lokal tidak dapat disimpan di browser ini.', error)
  }
}

function forgetCustomerOrder(orderNumber: string) {
  try {
    const next = readSavedCustomerOrders().filter((item) => item.order_number !== orderNumber)
    window.localStorage.setItem(CUSTOMER_ORDERS_STORAGE_KEY, JSON.stringify(next))
  } catch (error) {
    console.warn('Riwayat lokal tidak dapat diperbarui.', error)
  }
}


type CustomerCartLine = {
  product_id: string
  variant_id: string
  quantity: number
  requested_size: string
}

const CUSTOMER_CART_STORAGE_KEY = 'ononan-batik-customer-cart-v1'
const CUSTOMER_CART_UPDATED_EVENT = 'ononan-batik-cart-updated'

function readCustomerCart(): CustomerCartLine[] {
  try {
    const raw = window.localStorage.getItem(CUSTOMER_CART_STORAGE_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter((item): item is CustomerCartLine => Boolean(
      item && typeof item === 'object' &&
      typeof item.product_id === 'string' && item.product_id.length > 0 &&
      typeof item.variant_id === 'string' && item.variant_id.length > 0 &&
      Number.isInteger(item.quantity) && item.quantity >= 1 && item.quantity <= 99 &&
      typeof item.requested_size === 'string' && item.requested_size.trim().length > 0
    )).slice(0, 30)
  } catch {
    return []
  }
}

function saveCustomerCart(lines: CustomerCartLine[]) {
  try {
    window.localStorage.setItem(CUSTOMER_CART_STORAGE_KEY, JSON.stringify(lines))
    window.dispatchEvent(new Event(CUSTOMER_CART_UPDATED_EVENT))
  } catch (error) {
    console.warn('Keranjang tidak dapat disimpan di browser ini.', error)
  }
}

function countCustomerCartItems() {
  return readCustomerCart().reduce((total, line) => total + line.quantity, 0)
}

type SocialType = 'instagram' | 'facebook' | 'whatsapp'

function SocialIcon({ type }: { type: SocialType }) {
  if (type === 'instagram') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <rect x="3" y="3" width="18" height="18" rx="5" />
        <circle cx="12" cy="12" r="4" />
        <circle cx="17.5" cy="6.5" r="1" className="icon-fill" />
      </svg>
    )
  }

  if (type === 'facebook') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path
          className="icon-fill"
          d="M13.5 21v-8h2.7l.4-3h-3.1V8.1c0-.9.3-1.6 1.6-1.6H17V3.8c-.7-.1-1.7-.2-2.7-.2-2.7 0-4.5 1.6-4.5 4.6V10H7v3h2.8v8z"
        />
      </svg>
    )
  }

  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M20.5 11.7a8.5 8.5 0 0 1-12.6 7.5L3.5 20.5l1.3-4.2a8.5 8.5 0 1 1 15.7-4.6Z" />
      <path d="M9 8.2c.2-.4.4-.4.7-.4h.4c.2 0 .4.1.5.4l.7 1.7c.1.2.1.4-.1.6l-.5.6c-.2.2-.2.4-.1.6.4.8 1.1 1.5 2 1.9.2.1.4.1.6-.1l.7-.8c.2-.2.4-.2.6-.1l1.6.8c.3.1.4.3.3.6-.1.6-.4 1.2-.9 1.5-.5.4-1.2.5-2 .3-1.1-.3-2.4-1-3.5-2.1-1-.9-1.7-2-2-3.1-.2-.9 0-1.7.4-2.3.2-.1.4-.1.6-.1Z" />
    </svg>
  )
}

function Brand() {
  return (
    <Link
      className="brand"
      to="/"
      aria-label="Ononan Batik - Beranda"
    >
      <img
        className="brand-logo-image"
        src="/images/ononan-batik-logo.png"
        alt="Logo Ononan Batik"
      />
    </Link>
  )
}

function SiteHeader() {
  const [menuOpen, setMenuOpen] = useState(false)
  const [cartCount, setCartCount] = useState(() => countCustomerCartItems())

  useEffect(() => {
    const syncCartCount = () => setCartCount(countCustomerCartItems())
    window.addEventListener(CUSTOMER_CART_UPDATED_EVENT, syncCartCount)
    return () => window.removeEventListener(CUSTOMER_CART_UPDATED_EVENT, syncCartCount)
  }, [])

  const closeMenu = () => setMenuOpen(false)

  return (
    <header className="site-header">
      <div className="header-inner">
        <Brand />

        <button
          className="menu-toggle"
          type="button"
          aria-label="Buka atau tutup menu"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen(!menuOpen)}
        >
          {menuOpen ? '×' : '☰'}
        </button>

        <nav className={`site-nav ${menuOpen ? 'site-nav-open' : ''}`}>
          <NavLink to="/jelajahi" onClick={closeMenu}>
            Jelajahi
          </NavLink>
          <NavLink to="/profil" onClick={closeMenu}>
            Profil
          </NavLink>
          <NavLink to="/katalog" onClick={closeMenu}>
            Katalog
          </NavLink>
          <NavLink to="/best-seller" onClick={closeMenu}>
            Best Seller
          </NavLink>
          <NavLink to="/keranjang" onClick={closeMenu}>
            Keranjang{cartCount > 0 ? ` (${cartCount})` : ''}
          </NavLink>
          <NavLink to="/pesanan-saya" onClick={closeMenu}>
            Pesanan Saya
          </NavLink>
        </nav>

        <Link className="header-order" to="/pesan">
          Pesan Sekarang <span aria-hidden="true">↗</span>
        </Link>
      </div>
    </header>
  )
}

function safePublicUrl(value: string) {
  if (!value.trim()) return ''
  try {
    const url = new URL(value.trim())
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString() : ''
  } catch {
    return ''
  }
}

function SiteFooter() {
  const [businessProfile, setBusinessProfile] = useState(DEFAULT_PUBLIC_BUSINESS_PROFILE)

  useEffect(() => {
    let active = true
    fetchPublicBusinessProfile().then((nextProfile) => {
      if (active) setBusinessProfile(nextProfile)
    })
    return () => { active = false }
  }, [])

  const instagramUrl = safePublicUrl(businessProfile.instagram_url)
  const facebookUrl = safePublicUrl(businessProfile.facebook_url)
  const whatsappDigits = businessProfile.whatsapp_number.replace(/\D/g, '')
  const whatsappUrl = whatsappDigits.length >= 8 ? `https://wa.me/${whatsappDigits}` : ''

  return (
    <footer className="site-footer">
      <span className="footer-label">TEMUKAN KAMI</span>
      <div className="footer-social">
        <div className="social-item">
          <SocialIcon type="instagram" />
          {instagramUrl ? <a href={instagramUrl} target="_blank" rel="noreferrer">{businessProfile.instagram_handle}</a> : <span>{businessProfile.instagram_handle}</span>}
        </div>
        <div className="social-item">
          <SocialIcon type="facebook" />
          {facebookUrl ? <a href={facebookUrl} target="_blank" rel="noreferrer">{businessProfile.facebook_name}</a> : <span>{businessProfile.facebook_name}</span>}
        </div>
        <div className="social-item">
          <SocialIcon type="whatsapp" />
          {whatsappUrl ? <a href={whatsappUrl} target="_blank" rel="noreferrer">{businessProfile.whatsapp_display}</a> : <span>{businessProfile.whatsapp_display}</span>}
        </div>
      </div>
    </footer>
  )
}

function HomePage() {
  return (
    <div className="home-screen">
      <SiteHeader />

      <main className="home-hero">
        <section className="hero-copy">
          <p className="eyebrow">WARISAN MOTIF · KARYA PENUH MAKNA</p>

          <h1>
            Keindahan batik,
            <br />
            untuk setiap <em>cerita.</em>
          </h1>

          <p className="hero-description">
            Jelajahi ragam karya batik dan temukan motif yang
            mencerminkan karakter serta cerita Anda bersama Ononan Batik.
          </p>

          <div className="hero-actions">
            <Link className="button button-primary" to="/jelajahi">
              Pelajari Lebih Lanjut <span aria-hidden="true">→</span>
            </Link>

            <Link className="button button-secondary" to="/pesan">
              Pesan Sekarang <span aria-hidden="true">↗</span>
            </Link>
          </div>

          <p className="hero-note">
            Katalog dan informasi produk tersedia di halaman berikutnya.
          </p>
        </section>

        <section
          className="hero-art"
          aria-label="Area background utama Ononan Batik"
        >
          <span className="art-label">ONONAN BATIK · EST. —</span>

          <div className="art-placeholder">
            <span className="art-placeholder-line" />
            <span>AREA BACKGROUND BATIK</span>
            <small>
              Ganti dengan foto pilihanmu di
              <br />
              public/images/ononan-hero.jpg
            </small>
          </div>

          <span className="art-caption">
            Motif tradisi, dalam tampilan yang modern.
          </span>
        </section>
      </main>

      <SiteFooter />
    </div>
  )
}

function PageLayout({ children }: { children: ReactNode }) {
  return (
    <div className="site-page">
      <SiteHeader />
      <main className="page-content">{children}</main>
      <SiteFooter />
    </div>
  )
}

function ExplorePage() {
  return (
    <PageLayout>
      <section className="page-intro">
        <p className="eyebrow">MENGENAL ONONAN BATIK</p>
        <h1>Temukan cerita di balik setiap motif.</h1>
        <p>
          Kenali usaha kami, jelajahi koleksi batik, dan temukan produk yang
          sesuai dengan kebutuhan Anda.
        </p>
      </section>

      <section className="explore-grid">
        <Link className="explore-card" to="/profil">
          <span className="card-number">01 / PROFIL</span>
          <h2>Cerita Kami</h2>
          <p>Kenali Ononan Batik dan perjalanan usahanya.</p>
          <span className="card-link">Pelajari profil →</span>
        </Link>

        <Link className="explore-card" to="/katalog">
          <span className="card-number">02 / KOLEKSI</span>
          <h2>Katalog Batik</h2>
          <p>Jelajahi produk, kategori, motif, dan pilihan varian.</p>
          <span className="card-link">Lihat katalog →</span>
        </Link>

        <Link className="explore-card" to="/best-seller">
          <span className="card-number">03 / FAVORIT</span>
          <h2>Best Seller</h2>
          <p>Temukan produk terlaris berdasarkan penjualan yang valid.</p>
          <span className="card-link">Lihat best seller →</span>
        </Link>
      </section>
    </PageLayout>
  )
}


type ProfileIconKind = 'pin' | 'clock' | 'house'

function ProfileInfoIcon({ kind }: { kind: ProfileIconKind }) {
  return (
    <svg
      width="25"
      height="25"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {kind === 'pin' ? (
        <>
          <path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z" />
          <circle cx="12" cy="10" r="2.5" />
        </>
      ) : kind === 'clock' ? (
        <>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v5l3 2" />
        </>
      ) : (
        <>
          <path d="m3 10 9-7 9 7" />
          <path d="M5 9v11h14V9" />
          <path d="M9 20v-6h6v6" />
        </>
      )}
    </svg>
  )
}

function ProfilePage() {
  const [businessProfile, setBusinessProfile] = useState(DEFAULT_PUBLIC_BUSINESS_PROFILE)

  useEffect(() => {
    let active = true
    fetchPublicBusinessProfile().then((nextProfile) => {
      if (active) setBusinessProfile(nextProfile)
    })
    return () => { active = false }
  }, [])

  return (
    <PageLayout>
      <div className="profile-background">
        <section className="page-intro profile-intro">
          <p className="eyebrow">TENTANG ONONAN BATIK</p>
          <h1>Beragam batik, untuk beragam cerita.</h1>
          <p>
            Mengenal Ononan Batik, pilihan kain batik dari berbagai
            daerah untuk memenuhi kebutuhan grosir maupun eceran.
          </p>
        </section>

        <section className="profile-info-grid" aria-label="Informasi toko">
          <article className="profile-info-card">
            <div className="profile-info-icon"><ProfileInfoIcon kind="pin" /></div>
            <div>
              <h2>Alamat</h2>
              <p>{businessProfile.address || DEFAULT_PUBLIC_BUSINESS_PROFILE.address}</p>
            </div>
          </article>
          <article className="profile-info-card">
            <div className="profile-info-icon"><ProfileInfoIcon kind="clock" /></div>
            <div>
              <h2>Hari dan Jam Operasional</h2>
              <p>{businessProfile.operating_hours || DEFAULT_PUBLIC_BUSINESS_PROFILE.operating_hours}</p>
            </div>
          </article>
        </section>

        <section className="profile-story-panel">
          <span className="panel-kicker">CERITA KAMI</span>
          <h2>Menemukan batik dari berbagai daerah dalam satu tempat.</h2>
          <p>
            Ononan Batik menghadirkan beragam pilihan kain batik,
            tidak hanya batik Tegalan, tetapi juga batik dari daerah
            lain seperti Pekalongan dan berbagai sentra batik lainnya.
            Sebagai reseller, Ononan Batik melayani penjualan grosir
            maupun eceran untuk memenuhi kebutuhan pelanggan.
          </p>
          <p>
            Dengan beragam pilihan batik dari berbagai daerah,
            pelanggan dapat menemukan kain dan motif yang sesuai
            dengan kebutuhan, baik untuk penggunaan pribadi maupun
            untuk keperluan usaha.
          </p>
        </section>

        <section className="profile-branches">
          <div className="profile-info-icon"><ProfileInfoIcon kind="house" /></div>
          <p> Panjang (Pekalongan) dan Pakembaran (Slawi) Kabupaten Tegal.</p>
        </section>
      </div>
    </PageLayout>
  )
}

function formatRupiah(value: number) {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(value)
}

function CatalogPage({ bestSeller = false }: { bestSeller?: boolean }) {
  const [products, setProducts] = useState<CatalogProduct[]>([])
  const [loading, setLoading] = useState(!bestSeller)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false

    if (bestSeller) {
      setProducts([])
      setError(null)
      setLoading(false)

      return () => {
        cancelled = true
      }
    }

    setLoading(true)
    setError(null)

    fetchPublicProducts()
      .then(({ products, error }) => {
        if (cancelled) return

        setProducts(products)
        setError(error)
        setLoading(false)
      })
      .catch((err: unknown) => {
        if (cancelled) return

        console.error('Gagal memuat katalog:', err)
        setError('Katalog belum dapat dimuat.')
        setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [bestSeller])

  // Kelompokkan produk berdasarkan kategori yang dipilih admin.
  // Produk tanpa kategori tetap ditampilkan dalam kelompok tersendiri.
  const productsByCategory = products.reduce<
    Array<{ categoryName: string; products: CatalogProduct[] }>
  >((groups, product) => {
    const categoryName = product.category?.name?.trim() || 'Koleksi Lainnya'
    const existingGroup = groups.find((group) => group.categoryName === categoryName)

    if (existingGroup) {
      existingGroup.products.push(product)
    } else {
      groups.push({ categoryName, products: [product] })
    }

    return groups
  }, []).sort((a, b) => a.categoryName.localeCompare(b.categoryName, 'id'))

  return (
    <PageLayout>
      <section className="page-intro">
        <p className="eyebrow">
          {bestSeller ? 'KOLEKSI TERLARIS' : 'KOLEKSI ONONAN BATIK'}
        </p>

        <h1>
          {bestSeller
            ? 'Pilihan favorit pelanggan.'
            : 'Temukan batik pilihan Anda.'}
        </h1>

        <p>
          {bestSeller
            ? 'Koleksi terlaris akan ditampilkan berdasarkan transaksi yang valid.'
            : 'Jelajahi koleksi batik berdasarkan kategori, motif, harga, dan ketersediaan produk.'}
        </p>
      </section>

      {bestSeller ? (
        <section className="catalog-state" role="status">
          <h2>Koleksi best seller sedang dipersiapkan.</h2>
          <p>
            Produk terlaris akan ditampilkan setelah sistem transaksi
            selesai dibuat dan memiliki data penjualan yang valid.
          </p>
        </section>
      ) : loading ? (
        <section className="catalog-state" role="status">
          <h2>Memuat koleksi batik...</h2>
          <p>Sedang mengambil data produk dari database.</p>
        </section>
      ) : error ? (
        <section className="catalog-state" role="alert">
          <h2>Katalog belum dapat dimuat.</h2>
          <p>{error}</p>
          <button
            className="button button-primary"
            onClick={() => window.location.reload()}
          >
            Coba Lagi
          </button>
        </section>
      ) : products.length === 0 ? (
        <section className="catalog-state" role="status">
          <h2>Koleksi sedang dipersiapkan.</h2>
          <p>
            Produk resmi Ononan Batik belum tersedia. Setelah data produk
            ditambahkan ke database, produk akan ditampilkan di sini.
          </p>
        </section>
      ) : (
        <div
          className="catalog-category-list"
          style={{ display: 'flex', flexDirection: 'column', gap: '48px' }}
        >
          {productsByCategory.map((group) => (
            <section
              className="catalog-category-section"
              key={group.categoryName}
              aria-label={`Kategori ${group.categoryName}`}
            >
              <h2
                className="catalog-category-heading"
                style={{
                  margin: 0,
                  paddingBottom: '12px',
                  borderBottom: '1px solid #dfcdbb',
                  color: '#2b1a12',
                  fontSize: 'clamp(1.5rem, 2.2vw, 2rem)',
                  fontWeight: 500,
                }}
              >
                {group.categoryName}
              </h2>
              <div className="product-grid">
                {group.products.map((product) => {
            const variants = product.variants.filter(
              (variant) => variant.is_active,
            )

            const prices = variants
              .map((variant) => Number(variant.price))
              .filter(Number.isFinite)

            const minPrice =
              prices.length > 0 ? Math.min(...prices) : null

            const maxPrice =
              prices.length > 0 ? Math.max(...prices) : null

            const stock = variants.reduce(
              (total, variant) => total + variant.stock_quantity,
              0,
            )

            const lowStock = variants.some(
              (variant) =>
                variant.stock_quantity > 0 &&
                variant.stock_quantity <= variant.low_stock_threshold,
            )

            const images = [...product.images].sort(
              (a, b) =>
                Number(b.is_primary) - Number(a.is_primary) ||
                a.sort_order - b.sort_order,
            )

            const mainImage = images[0]
            const canOrder = variants.length > 0 && stock > 0

            const priceLabel =
              minPrice === null || maxPrice === null
                ? 'Harga belum tersedia'
                : minPrice === maxPrice
                  ? formatRupiah(minPrice)
                  : `${formatRupiah(minPrice)} – ${formatRupiah(maxPrice)}`

            return (
              <article className="product-card" key={product.id}>
                <div className="product-photo">
                  {mainImage ? (
                    <img
                      src={getProductImageUrl(mainImage.storage_path)}
                      alt={mainImage.alt_text || product.name}
                      loading="lazy"
                    />
                  ) : (
                    <div className="product-photo-placeholder">
                      <span>ONONAN BATIK</span>
                      <small>Foto produk belum tersedia</small>
                    </div>
                  )}

                  {product.is_featured && (
                    <span className="best-seller-label">
                      PRODUK UNGGULAN
                    </span>
                  )}
                </div>

                <div className="product-info">
                  <span className="product-category">
                    {product.category?.name || 'Koleksi Batik'}
                  </span>

                  <h2>{product.name}</h2>

                  <p>
                    {product.description ||
                      'Informasi produk akan diperbarui oleh admin.'}
                  </p>

                  <p className="product-price">{priceLabel}</p>

                  <span
                    className={`product-stock ${
                      !canOrder
                        ? 'stock-out'
                        : lowStock
                          ? 'stock-low'
                          : 'stock-normal'
                    }`}
                  >
                    {!canOrder
                      ? 'Stok habis'
                      : lowStock
                        ? 'Stok terbatas'
                        : 'Tersedia'}
                  </span>

                  {canOrder ? (
                    <Link
                      className="button button-primary product-button"
                      to={`/pesan?produk=${encodeURIComponent(product.id)}`}
                    >
                      Pesan Sekarang <span aria-hidden="true">→</span>
                    </Link>
                  ) : (
                    <button className="button product-button" disabled>
                      Belum Bisa Dipesan
                    </button>
                  )}
                </div>
              </article>
            )
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </PageLayout>
  )
}

function OrderPage() {
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const productId = searchParams.get('produk')

  const [product, setProduct] = useState<CatalogProduct | null>(null)
  const [loading, setLoading] = useState(Boolean(productId))
  const [error, setError] = useState<string | null>(null)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [selectedVariantId, setSelectedVariantId] = useState('')
  const [quantity, setQuantity] = useState('1')
  const [requestedSize, setRequestedSize] = useState('')

  useEffect(() => {
    let cancelled = false
    setSubmitError(null)
    setRequestedSize('')

    if (!productId) {
      setProduct(null)
      setSelectedVariantId('')
      setError(null)
      setLoading(false)
      return () => { cancelled = true }
    }

    setLoading(true)
    setError(null)
    setProduct(null)
    setSelectedVariantId('')

    fetchPublicProductById(productId)
      .then(({ product: nextProduct, error: fetchError }) => {
        if (cancelled) return
        setProduct(nextProduct)
        setError(fetchError)
        const firstAvailable = nextProduct?.variants.find(
          (variant) => variant.is_active && variant.stock_quantity > 0,
        )
        setSelectedVariantId(firstAvailable?.id ?? '')
        setLoading(false)
      })
      .catch((err: unknown) => {
        if (cancelled) return
        console.error('Gagal memuat produk:', err)
        setError('Produk belum dapat dimuat. Silakan coba kembali.')
        setLoading(false)
      })

    return () => { cancelled = true }
  }, [productId])

  const variants = product?.variants.filter((variant) => variant.is_active) ?? []
  const selectedVariant = variants.find((variant) => variant.id === selectedVariantId)
    ?? variants.find((variant) => variant.stock_quantity > 0)
    ?? null
  const numericQuantity = Number(quantity)
  const validQuantity = Number.isInteger(numericQuantity)
    && numericQuantity >= 1
    && numericQuantity <= 99
    && Boolean(selectedVariant)
    && numericQuantity <= (selectedVariant?.stock_quantity ?? 0)
  const subtotal = selectedVariant && validQuantity
    ? Number(selectedVariant.price) * numericQuantity
    : 0
  const mainImage = product
    ? [...product.images].sort(
        (a, b) => Number(b.is_primary) - Number(a.is_primary) || a.sort_order - b.sort_order,
      )[0]
    : null

  function handleAddToCart(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSubmitError(null)

    if (!product || !selectedVariant) {
      setSubmitError('Pilih produk dan varian yang masih tersedia.')
      return
    }
    if (!Number.isInteger(numericQuantity) || numericQuantity < 1 || numericQuantity > 99) {
      setSubmitError('Jumlah harus berupa bilangan bulat antara 1 dan 99.')
      return
    }
    if (!requestedSize.trim()) {
      setSubmitError('Isi ukuran yang diinginkan, atau tulis “Sesuai ukuran produk” jika mengikuti deskripsi katalog.')
      return
    }

    const existing = readCustomerCart()
    const quantityAlreadyInCart = existing
      .filter((line) => line.variant_id === selectedVariant.id)
      .reduce((total, line) => total + line.quantity, 0)
    if (quantityAlreadyInCart + numericQuantity > selectedVariant.stock_quantity) {
      setSubmitError(`Keranjang sudah berisi ${quantityAlreadyInCart} unit varian ini, sedangkan stok tersedia ${selectedVariant.stock_quantity}. Kurangi jumlah sebelum menambahkan.`)
      return
    }

    const sameLineIndex = existing.findIndex((line) =>
      line.product_id === product.id &&
      line.variant_id === selectedVariant.id &&
      line.requested_size.trim().toLocaleLowerCase('id-ID') === requestedSize.trim().toLocaleLowerCase('id-ID'),
    )

    let next: CustomerCartLine[]
    if (sameLineIndex >= 0) {
      next = existing.map((line, index) => index === sameLineIndex
        ? { ...line, quantity: line.quantity + numericQuantity }
        : line)
    } else {
      if (existing.length >= 30) {
        setSubmitError('Keranjang maksimal 30 baris produk. Hapus item yang tidak diperlukan terlebih dahulu.')
        return
      }
      next = [...existing, {
        product_id: product.id,
        variant_id: selectedVariant.id,
        quantity: numericQuantity,
        requested_size: requestedSize.trim(),
      }]
    }

    saveCustomerCart(next)
    navigate('/keranjang')
  }

  const showEmptySelectionBackground = !product && !loading && !error

  return (
    <PageLayout>
      <div className={showEmptySelectionBackground ? 'order-select-empty-background' : undefined}>
        <section className="page-intro">
          <p className="eyebrow">PILIH PRODUK</p>
          <h1>Pilih batik untuk keranjang Anda.</h1>
          <p>Pilih motif, jumlah, dan ukuran yang diinginkan. Anda bisa menambahkan produk lain sebelum membuat satu pesanan.</p>
        </section>

      {loading ? (
        <section className="information-panel order-panel" role="status">
          <p>Memuat informasi produk...</p>
        </section>
      ) : error ? (
        <section className="information-panel order-panel" role="alert">
          <h2>Produk belum dapat dimuat.</h2>
          <p>{error}</p>
          <Link className="button button-primary" to="/katalog">Buka katalog</Link>
        </section>
      ) : !product ? (
        <section className="information-panel order-panel">
          <span className="panel-kicker">PILIH PRODUK</span>
          <h2>Mulai dengan memilih produk.</h2>
          <p>Buka katalog dan tekan Pesan Sekarang pada produk yang ingin dimasukkan ke keranjang.</p>
          <div className="customer-history-actions">
            <Link className="button button-primary" to="/katalog">Buka Katalog</Link>
            <Link className="button button-secondary" to="/keranjang">Lihat Keranjang ({countCustomerCartItems()})</Link>
          </div>
        </section>
      ) : variants.length === 0 || !variants.some((variant) => variant.stock_quantity > 0) ? (
        <section className="information-panel order-panel">
          <span className="panel-kicker">PRODUK PILIHAN</span>
          <h2>{product.name}</h2>
          <p>Maaf, produk ini sedang tidak tersedia atau stoknya habis.</p>
          <Link className="button button-primary" to="/katalog">Pilih produk lain</Link>
        </section>
      ) : (
        <form className="checkout-form" onSubmit={handleAddToCart}>
          <div className="checkout-form-fields information-panel order-panel">
            <span className="panel-kicker">DETAIL PRODUK</span>
            <div className="checkout-product-heading">
              {mainImage ? (
                <img src={getProductImageUrl(mainImage.storage_path)} alt={mainImage.alt_text || product.name} />
              ) : (
                <div className="checkout-photo-placeholder">
                  <span>ONONAN BATIK</span>
                  <small>Foto belum tersedia</small>
                </div>
              )}
              <div>
                <h2>{product.name}</h2>
                <p>{product.category?.name || 'Koleksi Batik'}</p>
                <div className="checkout-product-details">
                  <span className="checkout-product-details-label">KETERANGAN PRODUK</span>
                  <p>{product.description?.trim() || 'Informasi produk belum tersedia.'}</p>
                </div>
              </div>
            </div>

            <label className="checkout-field">
              <span>Varian / motif *</span>
              <select
                value={selectedVariant?.id ?? ''}
                onChange={(event) => { setSelectedVariantId(event.target.value); setQuantity('1'); setSubmitError(null) }}
                required
              >
                {variants.map((variant) => (
                  <option key={variant.id} value={variant.id} disabled={variant.stock_quantity < 1}>
                    {variant.variant_name} — {variant.stock_quantity > 0 ? `stok ${variant.stock_quantity}` : 'stok habis'}
                  </option>
                ))}
              </select>
            </label>

            <div className="checkout-quantity-row">
              <label className="checkout-field">
                <span>Jumlah *</span>
                <input
                  type="number"
                  min="1"
                  max={Math.min(99, selectedVariant?.stock_quantity ?? 1)}
                  step="1"
                  value={quantity}
                  onChange={(event) => setQuantity(event.target.value)}
                  required
                />
              </label>
              <div className="checkout-variant-price">
                <span>Harga satuan</span>
                <strong>{selectedVariant ? formatRupiah(Number(selectedVariant.price)) : '—'}</strong>
                <small>Stok dan harga akan divalidasi kembali oleh database saat pesanan dibuat.</small>
              </div>
            </div>

            <label className="checkout-field">
              <span>Ukuran yang diinginkan *</span>
              <input
                type="text"
                value={requestedSize}
                onChange={(event) => setRequestedSize(event.target.value)}
                maxLength={150}
                required
                placeholder="Contoh: 2,1 x 1,1 meter"
              />
              <small className="checkout-field-help">
                Tulis ukuran untuk produk ini. Jika mengikuti ukuran di katalog, tulis “Sesuai ukuran produk”.
              </small>
            </label>

            {submitError && <div className="checkout-page-error" role="alert">{submitError}</div>}
          </div>

          <aside className="checkout-summary">
            <h2>Ringkasan pilihan</h2>
            <div className="checkout-summary-product">
              <strong>{product.name}</strong>
              <span>{selectedVariant?.variant_name || 'Pilih varian'} · {quantity || '0'} unit</span>
            </div>
            <div className="checkout-status-row">
              <span>Ukuran</span>
              <strong>{requestedSize.trim() || 'Belum diisi'}</strong>
            </div>
            <div className="checkout-status-row">
              <span>Subtotal item</span>
              <strong>{validQuantity ? formatRupiah(subtotal) : 'Periksa jumlah'}</strong>
            </div>
            <div className="checkout-notice">
              Ini belum membuat pesanan. Pilihan akan masuk ke keranjang; ongkos kirim dan pembayaran dikonfirmasi setelah Anda checkout.
            </div>
            <button className="button button-primary checkout-submit" type="submit" disabled={!selectedVariant || !validQuantity || !requestedSize.trim()}>
              Tambah ke Keranjang
            </button>
            <Link className="button button-secondary checkout-submit" to="/keranjang">Lihat Keranjang ({countCustomerCartItems()})</Link>
            <Link className="button button-secondary checkout-submit" to="/katalog">Kembali ke katalog</Link>
          </aside>
        </form>
      )}
      </div>
    </PageLayout>
  )
}

function CartPage() {
  const [lines, setLines] = useState<CustomerCartLine[]>(() => readCustomerCart())
  const [productsById, setProductsById] = useState<Record<string, CatalogProduct | null>>({})
  const [loadingProducts, setLoadingProducts] = useState(() => readCustomerCart().length > 0)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [customerName, setCustomerName] = useState('')
  const [customerPhone, setCustomerPhone] = useState('')
  const [customerAddress, setCustomerAddress] = useState('')
  const [paymentMethod, setPaymentMethod] = useState<OnlinePaymentMethod>('bank_transfer')
  const [notes, setNotes] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [createdOrder, setCreatedOrder] = useState<CreatedOnlineOrder | null>(null)
  const [submittedItems, setSubmittedItems] = useState<Array<{ productName: string; variantName: string; quantity: number; requestedSize: string }>>([])
  

  const productIdsKey = [...new Set(lines.map((line) => line.product_id))].sort().join('|')

  useEffect(() => {
    let cancelled = false
    if (!productIdsKey) {
      setProductsById({})
      setLoadError(null)
      setLoadingProducts(false)
      return () => { cancelled = true }
    }

    const productIds = productIdsKey.split('|')
    setLoadingProducts(true)
    setLoadError(null)
    Promise.all(productIds.map(async (id) => {
      const result = await fetchPublicProductById(id)
      return { id, product: result.product, error: result.error }
    }))
      .then((results) => {
        if (cancelled) return
        setProductsById(Object.fromEntries(results.map((result) => [result.id, result.product])))
        const firstError = results.find((result) => result.error)?.error
        setLoadError(firstError || null)
        setLoadingProducts(false)
      })
      .catch((err: unknown) => {
        if (cancelled) return
        console.error('Gagal memuat isi keranjang:', err)
        setLoadError('Detail keranjang belum dapat dimuat. Periksa koneksi lalu muat ulang halaman.')
        setLoadingProducts(false)
      })

    return () => { cancelled = true }
  }, [productIdsKey])

  const displayLines = lines.map((line, index) => {
    const product = productsById[line.product_id] ?? null
    const variant = product?.variants.find((item) => item.id === line.variant_id && item.is_active) ?? null
    const mainImage = product ? [...product.images].sort(
      (a, b) => Number(b.is_primary) - Number(a.is_primary) || a.sort_order - b.sort_order,
    )[0] : null
    return { ...line, index, product, variant, mainImage }
  })

  const variantTotals = new Map<string, number>()
  for (const line of displayLines) {
    variantTotals.set(line.variant_id, (variantTotals.get(line.variant_id) ?? 0) + line.quantity)
  }
  const stockProblem = displayLines.some((line) => line.variant && (variantTotals.get(line.variant_id) ?? 0) > line.variant.stock_quantity)
  const unavailableItems = displayLines.some((line) => !line.product || !line.variant)
  const subtotal = displayLines.reduce((total, line) => total + (line.variant ? Number(line.variant.price) * line.quantity : 0), 0)
  const cartReady = lines.length > 0 && !loadingProducts && !loadError && !stockProblem && !unavailableItems

  function commitCart(next: CustomerCartLine[]) {
    saveCustomerCart(next)
    setLines(next)
    setSubmitError(null)
  }

  function updateLineQuantity(index: number, nextQuantity: number) {
    if (!Number.isInteger(nextQuantity) || nextQuantity < 1 || nextQuantity > 99) return
    const target = displayLines[index]
    if (!target?.variant) return
    const totalForVariant = variantTotals.get(target.variant_id) ?? 0
    const quantityForOthers = totalForVariant - target.quantity
    if (quantityForOthers + nextQuantity > target.variant.stock_quantity) {
      setSubmitError(`Stok untuk ${target.product?.name || 'produk ini'} hanya ${target.variant.stock_quantity} unit. Jumlah di keranjang melebihi stok.`)
      return
    }
    commitCart(lines.map((line, lineIndex) => lineIndex === index ? { ...line, quantity: nextQuantity } : line))
  }

  function removeLine(index: number) {
    commitCart(lines.filter((_, lineIndex) => lineIndex !== index))
  }

  async function handleCreateOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSubmitError(null)
    if (!cartReady) {
      setSubmitError('Periksa kembali stok dan ketersediaan setiap produk di keranjang.')
      return
    }

    const itemsByVariant = new Map<string, number>()
    for (const line of displayLines) {
      itemsByVariant.set(line.variant_id, (itemsByVariant.get(line.variant_id) ?? 0) + line.quantity)
    }
    const itemNotes = displayLines.map((line) =>
      `- ${line.product?.name || 'Produk'} / ${line.variant?.variant_name || 'Varian'} (${line.quantity} unit): ukuran ${line.requested_size}`,
    ).join('\n')
    const orderNotes = [
      `Permintaan ukuran per produk:\n${itemNotes}`,
      notes.trim() ? `Catatan tambahan pelanggan: ${notes.trim()}` : null,
    ].filter(Boolean).join('\n\n')

    if (orderNotes.length > 1000) {
      setSubmitError('Catatan ukuran seluruh produk melebihi batas 1.000 karakter. Kurangi jumlah/baris produk dengan keterangan ukuran yang lebih singkat atau persingkat catatan tambahan.')
      return
    }

    setSubmitting(true)
    try {
      const result = await createOnlineOrder({
        items: [...itemsByVariant.entries()].map(([variant_id, quantity]) => ({ variant_id, quantity })),
        customer_name: customerName.trim(),
        customer_phone: customerPhone.trim(),
        customer_address: customerAddress.trim(),
        payment_method: paymentMethod,
        notes: orderNotes || null,
      })

      if (result.error || !result.data) {
        setSubmitError(result.error || 'Pesanan belum berhasil dibuat. Silakan coba kembali.')
        return
      }

      rememberCustomerOrder(result.data.order_number, result.data.customer_access_token, new Date().toISOString())
      setSubmittedItems(displayLines.map((line) => ({
        productName: line.product?.name || 'Produk',
        variantName: line.variant?.variant_name || 'Varian',
        quantity: line.quantity,
        requestedSize: line.requested_size,
      })))
      saveCustomerCart([])
      setLines([])
      setCreatedOrder(result.data)
    } catch (err) {
      console.error('Checkout keranjang gagal:', err)
      setSubmitError('Terjadi gangguan saat membuat pesanan. Periksa koneksi lalu coba lagi.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <PageLayout>
      <section className="page-intro">
        <p className="eyebrow">KERANJANG BELANJA</p>
        <h1>{createdOrder ? 'Pesanan Anda tercatat.' : 'Periksa pilihan batik Anda.'}</h1>
        <p>{createdOrder ? 'Simpan nomor pesanan dan lanjutkan pelacakan setelah admin mengonfirmasi ongkos kirim.' : 'Gabungkan beberapa motif dalam satu pesanan, lalu isi data pengiriman satu kali.'}</p>
      </section>

      {createdOrder ? (
        <section className="information-panel order-panel checkout-created" role="status">
          <span className="panel-kicker">PESANAN BERHASIL DIBUAT</span>
          <h2>Terima kasih, pesanan Anda tercatat.</h2>
          <p>Catat nomor pesanan berikut untuk komunikasi dengan admin Ononan Batik.</p>
          <div className="checkout-notice success">Pesanan belum lunas. Jangan melakukan transfer dahulu karena ongkos kirim dan instruksi pembayaran masih perlu dikonfirmasi admin.</div>
          <div className="checkout-status-row"><span>Nomor pesanan</span><strong>{createdOrder.order_number}</strong></div>
          <div className="checkout-status-row"><span>Status pembayaran</span><strong>Menunggu pembayaran</strong></div>
          <div className="checkout-status-row"><span>Metode pembayaran pilihan</span><strong>{paymentMethod === 'qris' ? 'QRIS' : 'Transfer bank'}</strong></div>
          <h3 className="cart-submitted-heading">Produk dalam pesanan</h3>
          <div className="checkout-order-lines">
            {submittedItems.map((item, index) => (
              <div className="checkout-order-line" key={`${item.productName}-${item.variantName}-${index}`}>
                <div><strong>{item.productName}</strong><small>{item.variantName} · {item.quantity} unit · Ukuran: {item.requestedSize}</small></div>
              </div>
            ))}
          </div>
          <div className="checkout-status-row"><span>Subtotal seluruh produk</span><strong>{formatRupiah(Number(createdOrder.subtotal))}</strong></div>
          <div className="checkout-status-row"><span>Ongkos kirim</span><strong>Belum dikonfirmasi</strong></div>
          <div className="checkout-status-row"><span>Reservasi stok sampai</span><strong>{new Date(createdOrder.stock_reserved_until).toLocaleString('id-ID')}</strong></div>
          <p className="checkout-expiry">Simpan tautan rahasia ini. Tautan digunakan untuk melihat status pesanan dan mengirim bukti pembayaran; jangan membagikannya kepada orang lain.</p>
          <div className="checkout-tracking-actions">
            <Link className="button button-primary" rel="noreferrer" to={`/pesanan/lacak?nomor=${encodeURIComponent(createdOrder.order_number)}&token=${encodeURIComponent(createdOrder.customer_access_token)}`}>Lacak Pesanan & Kirim Bukti Pembayaran</Link>
            <Link className="button button-secondary" to="/pesanan-saya">Pesanan Saya</Link>
            <Link className="button button-secondary" to="/katalog">Kembali ke katalog</Link>
          </div>
        </section>
      ) : lines.length === 0 ? (
        <section className="information-panel order-panel cart-empty-state">
          <span className="panel-kicker">KERANJANG KOSONG</span>
          <h2>Belum ada batik yang dipilih.</h2>
          <p>Pilih produk dari katalog, tentukan motif, jumlah, dan ukuran, lalu masukkan ke keranjang.</p>
          <Link className="button button-primary" to="/katalog">Jelajahi Katalog</Link>
        </section>
      ) : (
        <form className="checkout-form" onSubmit={handleCreateOrder}>
          <div className="checkout-form-fields information-panel order-panel cart-checkout-fields">
            <div className="cart-items-heading">
              <div><span className="panel-kicker">PRODUK DIPILIH</span><h2>Isi keranjang ({lines.reduce((total, line) => total + line.quantity, 0)} unit)</h2></div>
              <Link className="button button-secondary" to="/katalog">+ Tambah produk lain</Link>
            </div>

            {loadingProducts ? <p className="checkout-empty">Memuat produk dalam keranjang...</p> : null}
            {loadError && <div className="checkout-page-error" role="alert">{loadError}</div>}

            <div className="customer-cart-list">
              {displayLines.map((line) => (
                <article className="customer-cart-line" key={`${line.product_id}-${line.variant_id}-${line.requested_size}`}>
                  {line.mainImage ? <img className="customer-cart-line-image" src={getProductImageUrl(line.mainImage.storage_path)} alt={line.mainImage.alt_text || line.product?.name || 'Foto produk'} /> : <div className="customer-cart-line-image customer-cart-line-placeholder">ONONAN BATIK</div>}
                  <div className="customer-cart-line-main">
                    <h3>{line.product?.name || 'Produk tidak tersedia'}</h3>
                    <p>{line.product?.category?.name || 'Koleksi Batik'} · {line.variant?.variant_name || 'Varian tidak tersedia'}</p>
                    <p className="customer-cart-line-size">Ukuran yang diminta: <strong>{line.requested_size}</strong></p>
                    <p className="customer-cart-line-price">{line.variant ? formatRupiah(Number(line.variant.price)) : 'Harga tidak tersedia'} / unit</p>
                    {line.product && !line.variant && <p className="customer-cart-line-error">Varian tidak tersedia lagi. Hapus item ini lalu pilih motif lain.</p>}
                  </div>
                  <div className="customer-cart-line-controls">
                    <label><span>Jumlah</span><input type="number" min="1" max="99" value={line.quantity} disabled={!line.variant || submitting} onChange={(event) => updateLineQuantity(line.index, Number(event.target.value))} /></label>
                    <strong>{line.variant ? formatRupiah(Number(line.variant.price) * line.quantity) : '—'}</strong>
                    <button className="customer-cart-remove" type="button" onClick={() => removeLine(line.index)} disabled={submitting}>Hapus</button>
                  </div>
                </article>
              ))}
            </div>

            {stockProblem && <div className="checkout-page-error" role="alert">Jumlah keranjang melebihi stok terbaru untuk salah satu varian. Kurangi jumlah item sebelum checkout.</div>}
            {unavailableItems && !loadingProducts && <div className="checkout-page-error" role="alert">Ada produk/varian yang sudah tidak tersedia. Hapus item tersebut dari keranjang sebelum checkout.</div>}

            <h2 className="cart-submitted-heading">Data pemesanan</h2>
            <label className="checkout-field"><span>Nama lengkap *</span><input value={customerName} onChange={(event) => setCustomerName(event.target.value)} minLength={2} maxLength={120} autoComplete="name" required disabled={submitting} placeholder="Nama penerima pesanan" /></label>
            <label className="checkout-field"><span>Nomor WhatsApp *</span><input type="tel" inputMode="tel" value={customerPhone} onChange={(event) => setCustomerPhone(event.target.value)} minLength={8} maxLength={25} pattern="[0-9+() -]{8,25}" autoComplete="tel" required disabled={submitting} placeholder="Contoh: 081234567890" /></label>
            <label className="checkout-field"><span>Alamat lengkap pengiriman *</span><textarea value={customerAddress} onChange={(event) => setCustomerAddress(event.target.value)} minLength={10} maxLength={500} autoComplete="street-address" required disabled={submitting} rows={4} placeholder="Nama jalan, nomor rumah, desa/kelurahan, kecamatan, kota/kabupaten, kode pos" /></label>
            <div className="checkout-field"><span>Metode pembayaran yang diinginkan *</span><div className="checkout-choice">
              <label><input type="radio" name="cartPaymentMethod" value="bank_transfer" checked={paymentMethod === 'bank_transfer'} onChange={() => setPaymentMethod('bank_transfer')} disabled={submitting} /><span><strong>Transfer bank</strong><br />Instruksi pembayaran menunggu konfirmasi admin.</span></label>
              <label><input type="radio" name="cartPaymentMethod" value="qris" checked={paymentMethod === 'qris'} onChange={() => setPaymentMethod('qris')} disabled={submitting} /><span><strong>QRIS</strong><br />QR pembayaran akan diinformasikan setelah dikonfirmasi admin.</span></label>
            </div></div>
            <label className="checkout-field"><span>Catatan tambahan (opsional)</span><textarea value={notes} onChange={(event) => setNotes(event.target.value)} maxLength={700} rows={3} disabled={submitting} placeholder="Catatan tambahan untuk penjual atau kurir" /></label>
            {submitError && <div className="checkout-page-error" role="alert">{submitError}</div>}
          </div>

          <aside className="checkout-summary">
            <h2>Ringkasan pesanan</h2>
            <div className="checkout-order-lines">
              {displayLines.map((line) => <div className="checkout-order-line" key={`summary-${line.product_id}-${line.variant_id}-${line.requested_size}`}><div><strong>{line.product?.name || 'Produk tidak tersedia'}</strong><small>{line.variant?.variant_name || 'Varian'} · {line.quantity} unit · ukuran {line.requested_size}</small></div><strong>{line.variant ? formatRupiah(Number(line.variant.price) * line.quantity) : '—'}</strong></div>)}
            </div>
            <div className="checkout-status-row"><span>Jumlah jenis item</span><strong>{lines.length}</strong></div>
            <div className="checkout-status-row"><span>Total unit</span><strong>{lines.reduce((total, line) => total + line.quantity, 0)}</strong></div>
            <div className="checkout-status-row"><span>Ongkos kirim</span><strong>Belum dihitung</strong></div>
            <div className="checkout-summary-total"><span>Total sementara</span><strong>{formatRupiah(subtotal)}</strong></div>
            <div className="checkout-notice">Total sementara mencakup harga produk. Admin akan mengonfirmasi ongkos kirim dan instruksi pembayaran. Pesanan belum lunas sampai pembayaran diverifikasi.</div>
            <button className="button button-primary checkout-submit" type="submit" disabled={submitting || !cartReady}>{submitting ? 'Membuat pesanan...' : 'Pesan & Checkout'}</button>
            <Link className="button button-secondary checkout-submit" to="/katalog">Kembali ke katalog</Link>
          </aside>
        </form>
      )}
    </PageLayout>
  )
}


function paymentStatusLabel(status: string) {
  const labels: Record<string, string> = {
    unpaid: 'Menunggu pembayaran',
    proof_submitted: 'Menunggu verifikasi admin',
    paid: 'Lunas / terverifikasi',
    rejected: 'Bukti pembayaran ditolak',
    refunded: 'Dana dikembalikan',
  }
  return labels[status] ?? status
}

function fulfillmentStatusLabel(status: string) {
  const labels: Record<string, string> = {
    awaiting_payment: 'Menunggu pembayaran',
    processing: 'Sedang diproses',
    packed: 'Sudah dikemas',
    shipped: 'Sedang dikirim',
    ready_for_pickup: 'Siap diambil',
    completed: 'Selesai',
    cancelled: 'Dibatalkan / reservasi berakhir',
  }
  return labels[status] ?? status
}

function onlinePaymentMethodLabel(method: string) {
  return method === 'qris' ? 'QRIS' : method === 'bank_transfer' ? 'Transfer bank' : method
}

function OrderTrackingPage() {
  const [searchParams] = useSearchParams()
  const orderNumber = searchParams.get('nomor') ?? ''
  const accessToken = searchParams.get('token') ?? ''
  const [order, setOrder] = useState<OnlineOrderStatus | null>(null)
  const [loading, setLoading] = useState(true)
  const [refreshKey, setRefreshKey] = useState(0)
  const [error, setError] = useState('')
  const [proofFile, setProofFile] = useState<File | null>(null)
  const [transactionReference, setTransactionReference] = useState('')
  const [submittingProof, setSubmittingProof] = useState(false)
  const [message, setMessage] = useState('')

  useEffect(() => {
    let cancelled = false
    async function loadOrder() {
      setLoading(true)
      setError('')
      setMessage('')
      if (!orderNumber || !accessToken) {
        setOrder(null)
        setError('Tautan pelacakan tidak lengkap. Gunakan tombol “Lacak Pesanan” dari halaman pesanan berhasil dibuat. Nomor pesanan saja tidak cukup untuk membuka data pesanan.')
        setLoading(false)
        return
      }
      const result = await fetchOnlineOrderStatus(orderNumber, accessToken)
      if (cancelled) return
      setOrder(result.data)
      if (result.data) {
        rememberCustomerOrder(orderNumber, accessToken, result.data.created_at)
      }
      setError(result.error ?? '')
      setLoading(false)
    }
    void loadOrder().catch((err: unknown) => {
      if (cancelled) return
      console.error('Gagal memuat status pesanan:', err)
      setError('Status pesanan belum dapat dimuat. Periksa koneksi, lalu coba muat ulang.')
      setLoading(false)
    })
    return () => { cancelled = true }
  }, [orderNumber, accessToken, refreshKey])

  const reservationExpired = Boolean(
    order?.stock_reserved_until && new Date(order.stock_reserved_until).getTime() <= Date.now(),
  )
  const canUploadProof = Boolean(
    order && order.shipping_confirmed_at && !order.stock_released_at && !reservationExpired &&
    ['unpaid', 'rejected'].includes(order.payment_status) &&
    order.fulfillment_status === 'awaiting_payment',
  )

  async function handleSubmitProof(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setMessage('')
    if (!order || !proofFile) {
      setError('Pilih file bukti pembayaran terlebih dahulu.')
      return
    }
    setSubmittingProof(true)
    try {
      const result = await submitOnlinePaymentProof({
        orderNumber,
        accessToken,
        file: proofFile,
        transactionReference: transactionReference.trim() || null,
      })
      if (result.error) {
        setError(result.error)
        return
      }
      setProofFile(null)
      setTransactionReference('')
      setMessage('Bukti pembayaran berhasil dikirim. Pesanan belum lunas sampai admin memverifikasinya.')
      setRefreshKey((key) => key + 1)
    } catch (err) {
      console.error('Gagal mengirim bukti pembayaran:', err)
      setError('Bukti belum berhasil dikirim. Periksa koneksi dan coba kembali.')
    } finally {
      setSubmittingProof(false)
    }
  }

  return (
    <PageLayout>
      <section className="page-intro">
        <p className="eyebrow">STATUS PESANAN</p>
        <h1>Lacak pesanan Anda.</h1>
        <p>Gunakan tautan rahasia dari halaman pesanan berhasil dibuat untuk melihat status dan mengirim bukti pembayaran.</p>
      </section>

      {loading ? (
        <section className="information-panel order-panel"><p>Memuat status pesanan...</p></section>
      ) : error && !order ? (
        <section className="information-panel order-panel" role="alert">
          <h2>Pesanan belum dapat ditampilkan.</h2>
          <p>{error}</p>
          <Link className="button button-primary" to="/katalog">Kembali ke katalog</Link>
        </section>
      ) : order ? (
        <section className="information-panel order-panel checkout-created">
          <div className="checkout-tracking-heading">
            <span className="panel-kicker">NOMOR PESANAN</span>
            <strong className="checkout-order-number">{order.order_number}</strong>
          </div>
          <div className={`checkout-notice ${order.payment_status === 'paid' ? 'success' : ''}`}>
            <strong>{paymentStatusLabel(order.payment_status)}</strong>
            <p>Status proses pesanan: {fulfillmentStatusLabel(order.fulfillment_status)}.</p>
          </div>
          {message && <div className="checkout-notice success" role="status">{message}</div>}
          {error && <div className="checkout-page-error" role="alert">{error}</div>}
          <div className="checkout-status-row"><span>Dibuat pada</span><strong>{new Date(order.created_at).toLocaleString('id-ID')}</strong></div>
          <div className="checkout-status-row"><span>Metode pembayaran</span><strong>{onlinePaymentMethodLabel(order.payment_method)}</strong></div>
          <div className="checkout-status-row"><span>Subtotal produk</span><strong>{formatRupiah(Number(order.subtotal))}</strong></div>
          <div className="checkout-status-row"><span>Ongkos kirim</span><strong>{order.shipping_confirmed_at ? formatRupiah(Number(order.shipping_cost)) : 'Belum dikonfirmasi admin'}</strong></div>
          <div className="checkout-status-row"><span>Total pesanan</span><strong>{order.shipping_confirmed_at ? formatRupiah(Number(order.total_amount)) : 'Belum final'}</strong></div>

          <div className="checkout-order-lines">
            {order.items.map((item, index) => (
              <div className="checkout-order-line" key={`${order.order_number}-${index}`}>
                <div><strong>{item.product_name}</strong><small>{item.variant_name || 'Default'}{item.sku ? ` · ${item.sku}` : ''} · {item.quantity} unit</small></div>
                <strong>{formatRupiah(Number(item.line_total))}</strong>
              </div>
            ))}
          </div>

          {order.shipping_confirmed_at && order.payment_instructions ? (
            <div className="checkout-payment-instructions">
              <h2>Instruksi pembayaran dari admin</h2>
              <p>{order.payment_instructions}</p>
              <small>Periksa kembali nomor rekening/QRIS dan total. Status Lunas hanya muncul setelah admin memverifikasi pembayaran.</small>
            </div>
          ) : (
            <div className="checkout-notice">
              Admin belum mengonfirmasi ongkos kirim dan instruksi pembayaran. Jangan transfer atau mengirim bukti dahulu.
            </div>
          )}

          {order.payment_status === 'proof_submitted' ? (
            <div className="checkout-notice">Bukti pembayaran sudah diterima sistem dan sedang menunggu pemeriksaan admin.</div>
          ) : order.payment_status === 'paid' ? (
            <>
              <div className="checkout-notice success">Pembayaran sudah diverifikasi oleh admin. Nota pembayaran online tersedia di bawah ini.</div>
              {order.shipping_confirmed_at ? (
                <section className="online-receipt-print-area" aria-label="Nota pembayaran Ononan Batik">
                  <div className="online-receipt-header">
                    <div>
                      <p className="online-receipt-brand">ONONAN BATIK</p>
                      <h2>Nota Pembayaran</h2>
                      <p className="online-receipt-subtitle">Pesanan online · Pembayaran terverifikasi</p>
                    </div>
                    <div className="online-receipt-order-meta">
                      <span>Nomor pesanan</span>
                      <strong>{order.order_number}</strong>
                      <span>{new Date(order.created_at).toLocaleString('id-ID')}</span>
                    </div>
                  </div>

                  <div className="online-receipt-paid-status">LUNAS · TERVERIFIKASI ADMIN</div>

                  <div className="online-receipt-table-wrap">
                    <table className="online-receipt-table">
                      <thead>
                        <tr>
                          <th>Produk</th>
                          <th>Harga</th>
                          <th>Jumlah</th>
                          <th>Subtotal</th>
                        </tr>
                      </thead>
                      <tbody>
                        {order.items.map((item, index) => (
                          <tr key={`receipt-${order.order_number}-${index}`}>
                            <td>
                              <strong>{item.product_name}</strong>
                              <small>{item.variant_name || 'Default'}{item.sku ? ` · ${item.sku}` : ''}</small>
                            </td>
                            <td>{formatRupiah(Number(item.unit_price))}</td>
                            <td>{item.quantity}</td>
                            <td>{formatRupiah(Number(item.line_total))}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="online-receipt-total-list">
                    <div><span>Subtotal produk</span><strong>{formatRupiah(Number(order.subtotal))}</strong></div>
                    <div><span>Ongkos kirim</span><strong>{formatRupiah(Number(order.shipping_cost))}</strong></div>
                    <div className="online-receipt-grand-total"><span>Total dibayar</span><strong>{formatRupiah(Number(order.total_amount))}</strong></div>
                  </div>

                  <div className="online-receipt-payment-meta">
                    <div><span>Metode pembayaran</span><strong>{onlinePaymentMethodLabel(order.payment_method)}</strong></div>
                    <div><span>Status</span><strong>Lunas / terverifikasi admin</strong></div>
                  </div>

                  <p className="online-receipt-thanks">Terima kasih telah berbelanja di Ononan Batik.</p>
                  <p className="online-receipt-footnote">Simpan nota ini sebagai bukti transaksi. Untuk pertanyaan mengenai pesanan, sampaikan nomor pesanan kepada admin Ononan Batik.</p>

                  <div className="online-receipt-screen-actions">
                    <button className="button button-primary" type="button" onClick={() => window.print()}>
                      Cetak Nota / Simpan PDF
                    </button>
                    <span>Di jendela cetak, pilih “Save as PDF” untuk menyimpan berkas.</span>
                  </div>
                </section>
              ) : (
                <div className="checkout-notice">Pembayaran tercatat lunas, tetapi konfirmasi ongkos kirim tidak ditemukan. Hubungi admin sebelum mencetak nota.</div>
              )}
            </>
          ) : reservationExpired || order.stock_released_at || order.fulfillment_status === 'cancelled' ? (
            <div className="checkout-page-error">Masa reservasi stok sudah berakhir atau pesanan dibatalkan. Hubungi admin untuk mengecek ketersediaan sebelum melakukan pembayaran.</div>
          ) : canUploadProof ? (
            <form className="checkout-proof-form" onSubmit={handleSubmitProof}>
              <h2>{order.payment_status === 'rejected' ? 'Kirim ulang bukti pembayaran' : 'Kirim bukti pembayaran'}</h2>
              <p>Unggah bukti yang sesuai dengan pembayaran untuk total {formatRupiah(Number(order.total_amount))}. Admin akan memeriksa sebelum pesanan dianggap lunas.</p>
              <label className="checkout-field">
                <span>File bukti (JPG, PNG, WebP, atau PDF; maksimal 5 MB) *</span>
                <input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" required disabled={submittingProof} onChange={(event) => setProofFile(event.target.files?.[0] ?? null)} />
              </label>
              <label className="checkout-field">
                <span>Nomor referensi transfer (opsional)</span>
                <input value={transactionReference} maxLength={120} disabled={submittingProof} onChange={(event) => setTransactionReference(event.target.value)} placeholder="Nomor referensi dari aplikasi bank" />
              </label>
              <button className="button button-primary checkout-submit" type="submit" disabled={submittingProof || !proofFile}>
                {submittingProof ? 'Mengirim bukti...' : 'Kirim Bukti Pembayaran'}
              </button>
            </form>
          ) : null}

          <div className="checkout-tracking-actions">
            <button className="button button-secondary" type="button" onClick={() => setRefreshKey((key) => key + 1)} disabled={loading}>Muat ulang status</button>
            <Link className="button button-primary" to="/katalog">Kembali ke katalog</Link>
          </div>
          <p className="checkout-expiry">Tautan pelacakan ini bersifat rahasia karena berisi token akses pesanan. Jangan bagikan di media sosial atau grup umum.</p>
        </section>
      ) : null}
    </PageLayout>
  )
}

function CustomerOrderHistoryPage() {
  const [savedOrders, setSavedOrders] = useState<SavedCustomerOrder[]>([])
  const [statuses, setStatuses] = useState<Record<string, { order: OnlineOrderStatus | null; error: string | null }>>({})
  const [loading, setLoading] = useState(true)
  const [refreshKey, setRefreshKey] = useState(0)

  useEffect(() => {
    setSavedOrders(readSavedCustomerOrders())
  }, [])

  useEffect(() => {
    let cancelled = false

    async function loadStatuses() {
      if (savedOrders.length === 0) {
        setStatuses({})
        setLoading(false)
        return
      }

      setLoading(true)
      const entries = await Promise.all(
        savedOrders.map(async (saved) => {
          try {
            const result = await fetchOnlineOrderStatus(saved.order_number, saved.customer_access_token)
            return [saved.order_number, { order: result.data, error: result.error }] as const
          } catch (error) {
            console.error('Gagal memuat status pesanan tersimpan:', error)
            return [saved.order_number, { order: null, error: 'Status belum dapat dimuat.' }] as const
          }
        }),
      )

      if (cancelled) return
      setStatuses(Object.fromEntries(entries))
      setLoading(false)
    }

    void loadStatuses()
    return () => { cancelled = true }
  }, [savedOrders, refreshKey])

  function removeFromList(orderNumber: string) {
    forgetCustomerOrder(orderNumber)
    setSavedOrders(readSavedCustomerOrders())
    setStatuses((current) => {
      const next = { ...current }
      delete next[orderNumber]
      return next
    })
  }

  return (
    <PageLayout>
      <section className="page-intro">
        <p className="eyebrow">PESANAN PELANGGAN</p>
        <h1>Pesanan Saya</h1>
        <p>Lihat kembali pesanan yang tersimpan di browser ini dan buka detail statusnya.</p>
      </section>

      <section className="customer-history-panel">
        <div className="customer-history-heading">
          <div>
            <h2>Riwayat pesanan</h2>
            <p>{savedOrders.length} pesanan tersimpan di perangkat ini</p>
          </div>
          <button className="button button-secondary" type="button" onClick={() => setRefreshKey((key) => key + 1)} disabled={loading || savedOrders.length === 0}>
            Muat ulang
          </button>
        </div>

        <div className="checkout-notice">
          Daftar ini hanya tersimpan pada browser/perangkat ini. Jangan gunakan perangkat umum, karena tautan tersimpan memberi akses ke status dan pengiriman bukti pembayaran untuk pesanan tersebut. Untuk riwayat lintas perangkat, sistem akun pelanggan perlu ditambahkan.
        </div>

        {savedOrders.length === 0 ? (
          <div className="checkout-empty">
            <h3>Belum ada pesanan tersimpan.</h3>
            <p>Setelah checkout berhasil, pesanan baru akan tersimpan di sini. Pesanan lama yang dibuat sebelum fitur ini dipasang tidak otomatis muncul. Jika masih memiliki tautan rahasia pesanan lama, buka tautan tersebut untuk menyimpannya ke daftar ini.</p>
            <Link className="button button-primary" to="/katalog">Lihat katalog</Link>
          </div>
        ) : (
          <div className="customer-history-list">
            {savedOrders.map((saved) => {
              const status = statuses[saved.order_number]
              const order = status?.order
              const trackUrl = `/pesanan/lacak?nomor=${encodeURIComponent(saved.order_number)}&token=${encodeURIComponent(saved.customer_access_token)}`
              return (
                <article className="customer-history-card" key={saved.order_number}>
                  <div className="customer-history-card-top">
                    <div>
                      <span className="panel-kicker">NOMOR PESANAN</span>
                      <h3>{saved.order_number}</h3>
                      <p>Dibuat {new Date(saved.created_at).toLocaleString('id-ID')}</p>
                    </div>
                    <span className={`customer-history-status ${order?.payment_status === 'paid' ? 'paid' : ''}`}>
                      {order ? paymentStatusLabel(order.payment_status) : status?.error ? 'Status belum dimuat' : loading ? 'Memuat status...' : 'Status tidak tersedia'}
                    </span>
                  </div>

                  {order ? (
                    <>
                      <div className="checkout-status-row"><span>Proses pesanan</span><strong>{fulfillmentStatusLabel(order.fulfillment_status)}</strong></div>
                      <div className="checkout-status-row"><span>Subtotal produk</span><strong>{formatRupiah(Number(order.subtotal))}</strong></div>
                      <div className="checkout-status-row"><span>Ongkos kirim</span><strong>{order.shipping_confirmed_at ? formatRupiah(Number(order.shipping_cost)) : 'Belum dikonfirmasi'}</strong></div>
                    </>
                  ) : (
                    <p className="customer-history-muted">{status?.error || (loading ? 'Sedang mengambil status terbaru...' : 'Buka detail pesanan untuk mencoba kembali.')}</p>
                  )}

                  <div className="customer-history-actions">
                    <Link className="button button-primary" to={trackUrl}>Lihat status / bukti pembayaran</Link>
                    <button className="button button-secondary" type="button" onClick={() => removeFromList(saved.order_number)}>Hapus dari daftar ini</button>
                  </div>
                </article>
              )
            })}
          </div>
        )}
      </section>
    </PageLayout>
  )
}

function NotFoundPage() {
  return (
    <PageLayout>
      <section className="page-intro">
        <p className="eyebrow">404</p>
        <h1>Halaman tidak ditemukan.</h1>
        <Link className="button button-primary" to="/">
          Kembali ke Beranda
        </Link>
      </section>
    </PageLayout>
  )
}

function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/jelajahi" element={<ExplorePage />} />
      <Route path="/profil" element={<ProfilePage />} />
      <Route path="/katalog" element={<CatalogPage />} />
      <Route
        path="/best-seller"
        element={<CatalogPage bestSeller />}
      />
      <Route path="/pesan" element={<OrderPage />} />
      <Route path="/keranjang" element={<CartPage />} />
      <Route path="/pesanan/lacak" element={<OrderTrackingPage />} />
      <Route path="/pesanan-saya" element={<CustomerOrderHistoryPage />} />
      <Route path="/admin/login" element={<AdminLoginPage />} />
<Route path="/admin/dashboard" element={<AdminDashboardPage />} />
<Route path="/admin/products" element={<AdminProductsStockPage />}/>
<Route path="/admin/transactions" element={<AdminTransactionsPage />} />
      <Route path="/admin/online-orders" element={<AdminOnlineOrdersPage />} />
      <Route path="/admin/reports" element={<AdminReportsPage />} />
      <Route path="/admin/settings" element={<AdminSettingsPage />} />
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  )
}
