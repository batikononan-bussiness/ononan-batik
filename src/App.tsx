
import AdminTransactionsPage from './pages/admin/AdminTransactionsPage'
import AdminProductsStockPage from './pages/admin/AdminProductsStockPage'
import AdminLoginPage from './pages/admin/AdminLoginPage'
import AdminDashboardPage from './pages/admin/AdminDashboardPage'
import { useEffect, useState, type ReactNode } from 'react'
import {
  BrowserRouter,
  Link,
  NavLink,
  Route,
  Routes,
  useSearchParams,
} from 'react-router-dom'
import './App.css'


import {
  fetchPublicProductById,
  fetchPublicProducts,
  getProductImageUrl,
  type CatalogProduct,
} from './lib/catalog'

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
    <Link className="brand" to="/" aria-label="Ononan Batik - Beranda">
      <span className="brand-logo">LOGO</span>
      <span className="brand-name">
        ONONAN <strong>BATIK</strong>
      </span>
    </Link>
  )
}

function SiteHeader() {
  const [menuOpen, setMenuOpen] = useState(false)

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
        </nav>

        <Link className="header-order" to="/pesan">
          Pesan Sekarang <span aria-hidden="true">↗</span>
        </Link>
      </div>
    </header>
  )
}

function SiteFooter() {
  return (
    <footer className="site-footer">
      <span className="footer-label">TEMUKAN KAMI</span>

      <div className="footer-social">
        <div className="social-item">
          <SocialIcon type="instagram" />
          <span>@instagram_ononanbatik</span>
        </div>

        <div className="social-item">
          <SocialIcon type="facebook" />
          <span>Facebook Ononan Batik</span>
        </div>

        <div className="social-item">
          <SocialIcon type="whatsapp" />
          <span>+62 8xx xxxx xxxx</span>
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

function ProfilePage() {
  return (
    <PageLayout>
      <section className="page-intro">
        <p className="eyebrow">TENTANG KAMI</p>
        <h1>Profil Ononan Batik</h1>
        <p>
          Halaman ini akan memuat cerita usaha, alamat, informasi kontak,
          dan pengenalan karya Ononan Batik.
        </p>
      </section>

      <section className="information-panel">
        <span className="panel-kicker">INFORMASI USAHA</span>
        <h2>Cerita Ononan Batik akan ditampilkan di sini.</h2>
        <p>
          Informasi resmi akan ditambahkan setelah dikonfirmasi oleh pemilik
          usaha agar isi website akurat.
        </p>
      </section>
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
        <section className="product-grid">
          {products.map((product) => {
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
        </section>
      )}
    </PageLayout>
  )
}

function OrderPage() {
  const [searchParams] = useSearchParams()
  const productId = searchParams.get('produk')

  const [product, setProduct] = useState<CatalogProduct | null>(null)
  const [loading, setLoading] = useState(Boolean(productId))
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false

    if (!productId) {
      setProduct(null)
      setError(null)
      setLoading(false)

      return () => {
        cancelled = true
      }
    }

    setLoading(true)
    setError(null)

    fetchPublicProductById(productId)
      .then(({ product, error }) => {
        if (cancelled) return

        setProduct(product)
        setError(error)
        setLoading(false)
      })
      .catch((err: unknown) => {
        if (cancelled) return

        console.error('Gagal memuat produk:', err)
        setError('Produk belum dapat dimuat.')
        setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [productId])

  const variants = product?.variants.filter(
    (variant) => variant.is_active,
  ) ?? []

  const prices = variants
    .map((variant) => Number(variant.price))
    .filter(Number.isFinite)

  const minPrice = prices.length > 0 ? Math.min(...prices) : null
  const maxPrice = prices.length > 0 ? Math.max(...prices) : null

  const priceLabel =
    minPrice === null || maxPrice === null
      ? 'Harga belum tersedia'
      : minPrice === maxPrice
        ? formatRupiah(minPrice)
        : `${formatRupiah(minPrice)} – ${formatRupiah(maxPrice)}`

  return (
    <PageLayout>
      <section className="page-intro">
        <p className="eyebrow">PEMESANAN</p>
        <h1>Pesan batik pilihan Anda.</h1>
        <p>
          Produk yang dipilih dari katalog akan ditampilkan di sini.
        </p>
      </section>

      <section className="information-panel order-panel">
        <span className="panel-kicker">PRODUK PILIHAN</span>

        {loading ? (
          <p>Memuat informasi produk...</p>
        ) : error ? (
          <p role="alert">{error}</p>
        ) : product ? (
          <>
            <h2>{product.name}</h2>
            <p>
              Kategori: {product.category?.name || 'Belum ditentukan'}
            </p>
            <p>Harga: {priceLabel}</p>
            <p>Jumlah varian aktif: {variants.length}</p>

            <div className="notice-box">
              Informasi produk sudah dibaca dari database. Form checkout
              belum diaktifkan, jadi belum ada transaksi yang dibuat.
            </div>
          </>
        ) : (
          <>
            <h2>Mulai dengan memilih produk.</h2>
            <p>
              Buka katalog dan tekan Pesan Sekarang pada produk pilihanmu.
            </p>
          </>
        )}

        <Link className="button button-primary" to="/katalog">
          Buka Katalog <span aria-hidden="true">→</span>
        </Link>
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
      <Route path="/admin/login" element={<AdminLoginPage />} />
<Route path="/admin/dashboard" element={<AdminDashboardPage />} />
<Route path="/admin/products" element={<AdminProductsStockPage />}/>
<Route path="/admin/transactions" element={<AdminTransactionsPage />}/>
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
