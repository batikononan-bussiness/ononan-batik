
import { useState, type ReactNode } from 'react'
import {
  BrowserRouter,
  Link,
  NavLink,
  Route,
  Routes,
  useSearchParams,
} from 'react-router-dom'
import './App.css'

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

const placeholderProducts = [
  {
    id: 'produk-01',
    title: 'Produk Batik 01',
    category: 'Kategori produk',
  },
  {
    id: 'produk-02',
    title: 'Produk Batik 02',
    category: 'Kategori produk',
  },
  {
    id: 'produk-03',
    title: 'Produk Batik 03',
    category: 'Kategori produk',
  },
]

function CatalogPage({ bestSeller = false }: { bestSeller?: boolean }) {
  const products = placeholderProducts

  return (
    <PageLayout>
      <section className="page-intro">
        <p className="eyebrow">
          {bestSeller ? 'KOLEKSI TERLARIS' : 'KOLEKSI ONONAN BATIK'}
        </p>
        <h1>{bestSeller ? 'Pilihan best seller.' : 'Temukan batik pilihan Anda.'}</h1>
        <p>
          {bestSeller
            ? 'Produk terlaris akan dihitung dari transaksi yang valid dan telah dibayar.'
            : 'Katalog akan menampilkan foto, kategori, motif, varian, harga, dan stok produk.'}
        </p>
      </section>

      <div className="catalog-notice">
        Ini masih kerangka tampilan. Data asli dan stok akan dihubungkan ke
        Supabase setelah tahap desain selesai.
      </div>

      <section className="product-grid">
        {products.map((product, index) => (
          <article className="product-card" key={product.id}>
            <div className="product-placeholder">
              <span>FOTO PRODUK</span>
              <small>Gambar batik akan ditambahkan</small>
              {bestSeller && index === 0 && (
                <span className="best-seller-label">BEST SELLER</span>
              )}
            </div>

            <div className="product-info">
              <span className="product-category">{product.category}</span>
              <h2>{product.title}</h2>
              <p>Informasi produk akan diisi dari data toko.</p>
              <Link
                className="button button-primary product-button"
                to={`/pesan?produk=${product.id}`}
              >
                Pesan Sekarang <span aria-hidden="true">→</span>
              </Link>
            </div>
          </article>
        ))}
      </section>
    </PageLayout>
  )
}

function OrderPage() {
  const [searchParams] = useSearchParams()
  const productId = searchParams.get('produk')
  const selectedProduct = placeholderProducts.find(
    (product) => product.id === productId,
  )

  return (
    <PageLayout>
      <section className="page-intro">
        <p className="eyebrow">PEMESANAN</p>
        <h1>Pesan batik pilihan Anda.</h1>
        <p>
          Proses checkout akan terhubung dengan database setelah validasi
          harga, stok, dan aturan pembayaran selesai disiapkan.
        </p>
      </section>

      <section className="information-panel order-panel">
        <span className="panel-kicker">FORM PEMESANAN</span>
        <h2>
          {selectedProduct
            ? `Pilihan Anda: ${selectedProduct.title}`
            : 'Mulai dengan memilih produk.'}
        </h2>
        <p>
          {selectedProduct
            ? 'Produk ini akan otomatis dipilih pada alur checkout ketika fitur pemesanan diaktifkan.'
            : 'Pilih produk dari katalog agar produk pilihan bisa diteruskan ke halaman pemesanan.'}
        </p>
        <div className="notice-box">
          Pemesanan belum aktif dan tidak ada transaksi yang dikirim atau
          disimpan pada tahap ini.
        </div>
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
