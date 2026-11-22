
import GlobalLoadingOverlay from './components/GlobalLoadingOverlay'
import { showAppConfirm } from './lib/showAppConfirm'
import AdminTransactionsPage from './pages/admin/AdminTransactionsPage'
import AdminProductsStockPage from './pages/admin/AdminProductsStockPage'
import AdminLoginPage from './pages/admin/AdminLoginPage'
import AdminDashboardPage from './pages/admin/AdminDashboardPage'
import AdminOnlineOrdersPage from './pages/admin/AdminOnlineOrdersPage'
import AdminReportsPage from './pages/admin/AdminReportsPage'
import AdminSettingsPage from './pages/admin/AdminSettingsPage'
import AdminStoragePage from './pages/admin/AdminStoragePage'
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import {
  BrowserRouter,
  Link,
  NavLink,
  Route,
  Routes,
  useSearchParams,
  useNavigate,
  useLocation,
} from 'react-router-dom'
import './App.css'
import './Checkout.css'
import './OrderEmptyBackground.css'
import './CustomerReviews.css'
import './BestSeller.css'
import SearchIcon from './components/SearchIcon'
import { OrderStatusLoading } from './components/OrderStatusExperience'
import OrderStatusInline from './components/OrderStatusInline'
import OrderStatusNotification, { type OrderStatusToastItem } from './components/OrderStatusNotification'
import './SearchStyles.css'
import { createOnlineOrder, type CreatedOnlineOrder, type OnlinePaymentMethod } from './lib/checkout'
import { cancelOnlineOrder, fetchOnlineOrderStatus, fetchCustomerOrderReview, submitCustomerOrderReview, type CustomerOrderReviewStatus, type OnlineOrderStatus } from './lib/orderTracking'
import { DEFAULT_PUBLIC_BUSINESS_PROFILE, fetchPublicBusinessProfile } from './lib/storeSettings'
import { fetchBestSellerStats, fetchPublicSoldCountVisibility, getTopBestSellerProducts, type BestSellerStat } from './lib/bestSellers'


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


type CustomerOrderStatusSnapshot = 'pending' | 'paid' | 'rejected' | 'cancelled'
const CUSTOMER_ORDER_STATUS_SNAPSHOT_KEY = 'ononan-batik-order-status-snapshots-v1'

function readCustomerOrderStatusSnapshots(): Record<string, CustomerOrderStatusSnapshot> {
  try {
    const raw = window.localStorage.getItem(CUSTOMER_ORDER_STATUS_SNAPSHOT_KEY)
    if (!raw) return {}
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    const valid: Record<string, CustomerOrderStatusSnapshot> = {}
    for (const [orderNumber, value] of Object.entries(parsed)) {
      if (value === 'pending' || value === 'paid' || value === 'rejected' || value === 'cancelled') {
        valid[orderNumber] = value
      }
    }
    return valid
  } catch {
    return {}
  }
}

function writeCustomerOrderStatusSnapshots(snapshots: Record<string, CustomerOrderStatusSnapshot>) {
  try {
    window.localStorage.setItem(CUSTOMER_ORDER_STATUS_SNAPSHOT_KEY, JSON.stringify(snapshots))
  } catch {
    // Notifikasi tetap tidak mengganggu halaman jika penyimpanan browser tidak tersedia.
  }
}

function seedCustomerOrderStatusSnapshot(orderNumber: string) {
  const snapshots = readCustomerOrderStatusSnapshots()
  if (!snapshots[orderNumber]) {
    snapshots[orderNumber] = 'pending'
    writeCustomerOrderStatusSnapshots(snapshots)
  }
}

function getCustomerOrderStatusSnapshot(order: OnlineOrderStatus): CustomerOrderStatusSnapshot {
  if (order.fulfillment_status === 'cancelled' && order.rejection_reason) return 'rejected'
  if (order.fulfillment_status === 'cancelled') return 'cancelled'
  if (order.payment_status === 'paid') return 'paid'
  return 'pending'
}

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
    window.dispatchEvent(new Event('ononan:customer-orders-updated'))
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
  size_id?: string | null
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
      typeof item.requested_size === 'string' && item.requested_size.trim().length > 0 &&
      (item.size_id == null || typeof item.size_id === 'string')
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

function Brand({ expanded, onClick }: { expanded: boolean; onClick: () => void }) {
  return (
    <button
      className={`brand${expanded ? ' brand-expanded' : ''}`}
      type="button"
      aria-label={expanded ? 'Tutup navigasi Ononan Batik' : 'Buka navigasi Ononan Batik'}
      aria-expanded={expanded}
      aria-controls="customer-desktop-navigation"
      onClick={onClick}
    >
      <span className="brand-mark-window" aria-hidden="true">
        <img className="brand-logo-image brand-logo-mark" src="/images/ononan-batik-mark.png" alt="" />
      </span>
      <img className="brand-full-logo" src="/images/ononan-batik-logo.png" alt="Ononan Batik" />
    </button>
  )
}

function CustomerNavIcon({ name }: { name: 'home' | 'catalog' | 'cart' | 'orders' | 'more' | 'explore' | 'profile' | 'best' }) {
  const shared = {
    width: 21,
    height: 21,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.8,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true as const,
  }

  switch (name) {
    case 'home':
      return <svg {...shared}><path d="m3 10 9-7 9 7"/><path d="M5 9v11h14V9M9 20v-6h6v6"/></svg>
    case 'catalog':
      return <svg {...shared}><path d="M4 5.5 12 2l8 3.5v13L12 22l-8-3.5z"/><path d="m4.5 5.8 7.5 3.4 7.5-3.4M12 9.2V22"/></svg>
    case 'cart':
      return <svg {...shared}><circle cx="9" cy="20" r="1"/><circle cx="18" cy="20" r="1"/><path d="M2.5 3h2l2.3 12.2a2 2 0 0 0 2 1.6h9.1a2 2 0 0 0 1.9-1.5L21 8H6"/></svg>
    case 'orders':
      return <svg {...shared}><path d="M6 3.5h12v17l-3-1.8-3 1.8-3-1.8-3 1.8z"/><path d="M9 8h6M9 12h6M9 16h3"/></svg>
    case 'explore':
      return <svg {...shared}><circle cx="12" cy="12" r="9"/><path d="m15.8 8.2-2.4 5.2-5.2 2.4 2.4-5.2z"/></svg>
    case 'profile':
      return <svg {...shared}><circle cx="12" cy="8" r="3.5"/><path d="M4.5 20c.8-3.4 3.4-5.2 7.5-5.2s6.7 1.8 7.5 5.2"/></svg>
    case 'best':
      return <svg {...shared}><path d="m12 3 2.7 5.5 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/></svg>
    default:
      return <svg {...shared}><circle cx="5" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="19" cy="12" r="1.2"/></svg>
  }
}

function CustomerMobileTabBar({ cartCount }: { cartCount: number }) {
  const [moreOpen, setMoreOpen] = useState(false)
  const location = useLocation()
  const moreIsActive = ['/jelajahi', '/profil', '/best-seller'].includes(location.pathname)

  const closeMore = () => setMoreOpen(false)

  return (
    <nav className="customer-bottom-nav" aria-label="Navigasi utama pelanggan">
      <NavLink to="/" end className={({ isActive }) => `customer-bottom-tab${isActive ? ' active' : ''}`} onClick={closeMore}>
        <CustomerNavIcon name="home" />
        <span>Beranda</span>
      </NavLink>
      <NavLink to="/katalog" className={({ isActive }) => `customer-bottom-tab${isActive ? ' active' : ''}`} onClick={closeMore}>
        <CustomerNavIcon name="catalog" />
        <span>Katalog</span>
      </NavLink>
      <NavLink to="/keranjang" className={({ isActive }) => `customer-bottom-tab${isActive ? ' active' : ''}`} onClick={closeMore}>
        <span className="customer-bottom-icon-wrap">
          <CustomerNavIcon name="cart" />
          {cartCount > 0 && <span className="customer-bottom-count">{cartCount > 99 ? '99+' : cartCount}</span>}
        </span>
        <span>Keranjang</span>
      </NavLink>
      <NavLink to="/pesanan-saya" className={({ isActive }) => `customer-bottom-tab${isActive ? ' active' : ''}`} onClick={closeMore}>
        <CustomerNavIcon name="orders" />
        <span>Pesanan</span>
      </NavLink>
      <div className="customer-bottom-more-wrap">
        <button
          className={`customer-bottom-tab customer-bottom-more-button${moreOpen || moreIsActive ? ' active' : ''}`}
          type="button"
          aria-expanded={moreOpen}
          aria-haspopup="menu"
          onClick={() => setMoreOpen((current) => !current)}
        >
          <CustomerNavIcon name="more" />
          <span>Lainnya</span>
        </button>
        {moreOpen && (
          <div className="customer-bottom-more-menu" role="menu">
            <NavLink to="/jelajahi" role="menuitem" onClick={closeMore}><CustomerNavIcon name="explore" />Jelajahi</NavLink>
            <NavLink to="/profil" role="menuitem" onClick={closeMore}><CustomerNavIcon name="profile" />Profil</NavLink>
            <NavLink to="/best-seller" role="menuitem" onClick={closeMore}><CustomerNavIcon name="best" />Best Seller</NavLink>
          </div>
        )}
      </div>
    </nav>
  )
}

function SiteHeader() {
  const [cartCount, setCartCount] = useState(() => countCustomerCartItems())
  const [navExpanded, setNavExpanded] = useState(false)
  const headerRef = useRef<HTMLElement | null>(null)
  const navigate = useNavigate()

  useEffect(() => {
    const syncCartCount = () => setCartCount(countCustomerCartItems())
    window.addEventListener(CUSTOMER_CART_UPDATED_EVENT, syncCartCount)
    return () => window.removeEventListener(CUSTOMER_CART_UPDATED_EVENT, syncCartCount)
  }, [])

  useEffect(() => {
    const closeOnOutsideClick = (event: PointerEvent) => {
      const target = event.target
      if (target instanceof Node && !headerRef.current?.contains(target)) {
        setNavExpanded(false)
      }
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setNavExpanded(false)
    }

    document.addEventListener('pointerdown', closeOnOutsideClick)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [])

  const handleBrandClick = () => {
    if (window.matchMedia('(max-width: 760px)').matches) {
      setNavExpanded(false)
      navigate('/')
      return
    }
    setNavExpanded((current) => !current)
  }

  const closeDesktopNav = () => setNavExpanded(false)

  return (
    <header ref={headerRef} className="site-header">
      <div className={`header-inner ${navExpanded ? 'nav-expanded' : 'nav-collapsed'}`}>
        <Brand expanded={navExpanded} onClick={handleBrandClick} />

        <nav
          id="customer-desktop-navigation"
          className={`site-nav${navExpanded ? ' site-nav-open' : ''}`}
          aria-label="Navigasi utama pelanggan"
          aria-hidden={!navExpanded}
        >
          <NavLink to="/jelajahi" tabIndex={navExpanded ? 0 : -1} onClick={closeDesktopNav}>Jelajahi</NavLink>
          <NavLink to="/profil" tabIndex={navExpanded ? 0 : -1} onClick={closeDesktopNav}>Profil</NavLink>
          <NavLink to="/katalog" tabIndex={navExpanded ? 0 : -1} onClick={closeDesktopNav}>Katalog</NavLink>
          <NavLink to="/best-seller" tabIndex={navExpanded ? 0 : -1} onClick={closeDesktopNav}>Best Seller</NavLink>
          <NavLink to="/keranjang" tabIndex={navExpanded ? 0 : -1} onClick={closeDesktopNav}>Keranjang{cartCount > 0 ? ` (${cartCount})` : ''}</NavLink>
          <NavLink to="/pesanan-saya" tabIndex={navExpanded ? 0 : -1} onClick={closeDesktopNav}>Pesanan Saya</NavLink>
        </nav>
      </div>
      <CustomerMobileTabBar cartCount={cartCount} />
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

function safeGoogleMapsUrl(value: string) {
  if (!value.trim()) return ''
  try {
    const url = new URL(value.trim())
    const host = url.hostname.toLowerCase()
    const isGoogleMapsHost = host === 'maps.app.goo.gl'
      || host === 'goo.gl'
      || /^([a-z0-9-]+\.)*google\.(com|co\.[a-z]{2}|[a-z]{2,3})$/.test(host)
    return url.protocol === 'https:' && isGoogleMapsHost ? url.toString() : ''
  } catch {
    return ''
  }
}

function buildGoogleMapsEmbedUrl(shareUrl: string, fallbackAddress: string) {
  const safeShareUrl = safeGoogleMapsUrl(shareUrl)
  if (!safeShareUrl) return ''

  try {
    const parsed = new URL(safeShareUrl)
    if (parsed.pathname.includes('/maps/embed')) return parsed.toString()

    // Full Google Maps links often contain coordinates; use them for an accurate preview.
    const coordinates = parsed.href.match(/(?:@|!3d)(-?\d+(?:\.\d+)?)(?:,|!4d)(-?\d+(?:\.\d+)?)/)
    if (coordinates) {
      const query = `${coordinates[1]},${coordinates[2]}`
      return `https://maps.google.com/maps?q=${encodeURIComponent(query)}&z=16&output=embed`
    }

    for (const key of ['q', 'query', 'destination', 'll', 'center']) {
      const value = parsed.searchParams.get(key)
      if (value && value.trim()) {
        return `https://maps.google.com/maps?q=${encodeURIComponent(value.trim())}&z=16&output=embed`
      }
    }

    const place = parsed.pathname.match(/\/maps\/place\/([^/]+)/)
    const placeText = place?.[1]?.replace(/\+/g, ' ')
    const query = placeText || fallbackAddress || 'Slawi, Kabupaten Tegal, Jawa Tengah'
    return `https://maps.google.com/maps?q=${encodeURIComponent(decodeURIComponent(query))}&z=16&output=embed`
  } catch {
    const query = fallbackAddress || 'Slawi, Kabupaten Tegal, Jawa Tengah'
    return `https://maps.google.com/maps?q=${encodeURIComponent(query)}&z=16&output=embed`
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

function getHomeProductImage(product: CatalogProduct): string | null {
  const primaryImage = [...(product.images ?? [])].sort(
    (a, b) => Number(b.is_primary) - Number(a.is_primary) || a.sort_order - b.sort_order,
  )[0]
  if (primaryImage?.storage_path) return getProductImageUrl(primaryImage.storage_path)

  const motifImage = product.variants?.find((variant) => variant.variant_image_path)?.variant_image_path
  return motifImage ? getProductImageUrl(motifImage) : null
}

function getHomeCategoryDescription(categoryName: string): string {
  const name = categoryName.trim().toLocaleLowerCase('id-ID')

  if (name.includes('kain')) return 'Kain batik pilihan untuk bahan busana, jahitan, dan berbagai kreasi.'
  if (name.includes('gamis')) return 'Busana gamis bermotif batik untuk tampilan anggun di berbagai kesempatan.'
  if (name.includes('baju')) return 'Pilihan baju batik untuk melengkapi gaya sehari-hari maupun acara khusus.'
  if (name.includes('mukena')) return 'Mukena bermotif batik dengan sentuhan khas untuk menemani ibadah.'
  if (name.includes('sprei')) return 'Sprei bermotif batik untuk menghadirkan nuansa hangat pada ruang istirahat.'
  if (name.includes('daster')) return 'Busana santai bermotif batik yang nyaman untuk aktivitas di rumah.'
  if (name.includes('sarung')) return 'Sarung batik sebagai pelengkap busana dan kebutuhan sehari-hari.'

  return `Temukan koleksi ${categoryName} dengan motif khas Ononan Batik.`
}

function HomePage() {
  const [activeHeroBackground, setActiveHeroBackground] = useState(0)
  const [homeProducts, setHomeProducts] = useState<CatalogProduct[]>([])
  const [businessProfile, setBusinessProfile] = useState(DEFAULT_PUBLIC_BUSINESS_PROFILE)

  useEffect(() => {
    // Honor the visitor's reduced-motion preference.
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

    const intervalId = window.setInterval(() => {
      setActiveHeroBackground((current) => (current === 0 ? 1 : 0))
    }, 3000)

    return () => window.clearInterval(intervalId)
  }, [])

  useEffect(() => {
    let active = true
    fetchPublicProducts()
      .then(({ products }) => {
        if (active) setHomeProducts(products)
      })
      .catch((error: unknown) => {
        console.warn('Koleksi landing page belum dapat dimuat:', error)
      })
    return () => { active = false }
  }, [])

  useEffect(() => {
    let active = true
    fetchPublicBusinessProfile().then((profile) => {
      if (active) setBusinessProfile(profile)
    })
    return () => { active = false }
  }, [])

  const categoryMap = homeProducts.reduce<Map<string, CatalogProduct[]>>((groups, product) => {
    const categoryName = product.category?.name?.trim() || 'Koleksi Lainnya'
    const group = groups.get(categoryName) ?? []
    group.push(product)
    groups.set(categoryName, group)
    return groups
  }, new Map())
  const homeCategories = [...categoryMap.entries()]
    .map(([name, products]) => ({
      name,
      products,
      image: products.map(getHomeProductImage).find((image): image is string => Boolean(image)) ?? null,
    }))
    .slice(0, 3)
  const featuredProducts = (homeProducts.filter((product) => product.is_featured).length > 0
    ? homeProducts.filter((product) => product.is_featured)
    : homeProducts).slice(0, 3)
  const storyProduct = homeProducts.find((product) => getHomeProductImage(product))
  const storyImage = (storyProduct ? getHomeProductImage(storyProduct) : null) ?? '/images/ononan-hero-2.jpg'

  return (
    <div className="home-screen">
      <SiteHeader />

      {/* Hero lama dipertahankan: slideshow, teks, tombol, dan navbar tidak diubah. */}
      <main className="home-hero">
        <div
          className={`home-hero-background home-hero-background--first${activeHeroBackground === 0 ? ' is-active' : ''}`}
          aria-hidden="true"
        />
        <div
          className={`home-hero-background home-hero-background--second${activeHeroBackground === 1 ? ' is-active' : ''}`}
          aria-hidden="true"
        />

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

      {/* Landing page tambahan hanya berada di bawah hero pada halaman Beranda. */}
      <section className="home-landing-sections" aria-label="Informasi Ononan Batik">
        <div className="home-landing-story home-landing-container">
          <div className="home-landing-story-media">
            <img src={storyImage} alt={storyProduct ? `Koleksi ${storyProduct.name} dari Ononan Batik` : 'Koleksi batik Ononan Batik'} loading="lazy" />
            <span className="home-landing-image-note">WARISAN MOTIF · ONONAN BATIK</span>
          </div>
          <div className="home-landing-story-copy">
            <p className="home-landing-eyebrow">CERITA DI BALIK KAIN</p>
            <h2>Batik bukan sekadar motif. Ada cerita yang ikut dibawa.</h2>
            <p>
              Ononan Batik menghadirkan pilihan karya batik untuk menemani berbagai momen.
              Temukan motif, warna, dan produk yang terasa dekat dengan cerita Anda.
            </p>
            <Link className="home-landing-featured-button home-landing-text-button" to="/profil">
              Kenali cerita Ononan Batik <span aria-hidden="true">↗</span>
            </Link>
          </div>
        </div>

        <div className="home-landing-categories-wrap">
          <div className="home-landing-container">
            <div className="home-landing-section-heading">
              <div>
                <p className="home-landing-eyebrow">PILIHAN UNTUK ANDA</p>
                <h2>Jelajahi kategori produk</h2>
                <p>Temukan koleksi berdasarkan jenis produk yang Anda cari.</p>
              </div>
              <Link className="home-landing-featured-button home-landing-text-button" to="/katalog">
                Jelajahi semua kategori <span aria-hidden="true">→</span>
              </Link>
            </div>

            {homeCategories.length > 0 ? (
              <div className="home-landing-category-grid">
                {homeCategories.map((category) => (
                  <Link className="home-landing-category-card" to="/katalog" key={category.name}>
                    <div className="home-landing-category-image">
                      {category.image ? (
                        <img src={category.image} alt={`Koleksi kategori ${category.name}`} loading="lazy" />
                      ) : (
                        <div className="home-landing-category-placeholder">ONONAN BATIK</div>
                      )}
                    </div>
                    <div className="home-landing-category-content">
                      <div className="home-landing-category-copy">
                        <h3>{category.name}</h3>
                        <p>{getHomeCategoryDescription(category.name)}</p>
                      </div>
                      <span className="home-landing-round-arrow" aria-hidden="true">
                        <svg viewBox="0 0 24 24" focusable="false">
                          <path d="M7 17 17 7M8 7h9v9" />
                        </svg>
                      </span>
                    </div>
                  </Link>
                ))}
              </div>
            ) : (
              <div className="home-landing-empty-category">
                <p>Koleksi kategori sedang dipersiapkan.</p>
                <Link className="home-landing-featured-button home-landing-text-button" to="/katalog">Buka katalog <span aria-hidden="true">→</span></Link>
              </div>
            )}
          </div>
        </div>

        <div className="home-landing-featured home-landing-container">
          <div className="home-landing-section-heading">
            <div>
              <p className="home-landing-eyebrow">KOLEKSI PILIHAN</p>
              <h2>Temukan karya yang menarik perhatian Anda</h2>
              <p>Lihat beberapa pilihan produk dari katalog Ononan Batik.</p>
            </div>
            <Link className="home-landing-featured-button" to="/katalog">
              Lihat semua produk <span aria-hidden="true">→</span>
            </Link>
          </div>

          {featuredProducts.length > 0 ? (
            <div className="home-landing-product-grid">
              {featuredProducts.map((product) => {
                const image = getHomeProductImage(product)
                const activeVariants = product.variants.filter((variant) => variant.is_active)
                const prices = activeVariants.map((variant) => Number(variant.price)).filter(Number.isFinite)
                const minPrice = prices.length > 0 ? Math.min(...prices) : null
                return (
                  <article className="home-landing-product-card" key={product.id}>
                    <Link className="home-landing-product-image" to={`/pesan?produk=${encodeURIComponent(product.id)}`} aria-label={`Lihat ${product.name}`}>
                      {image ? <img src={image} alt={product.name} loading="lazy" /> : <span>ONONAN BATIK</span>}
                    </Link>
                    <div className="home-landing-product-copy">
                      <p className="home-landing-product-category">{product.category?.name || 'KOLEKSI BATIK'}</p>
                      <h3>{product.name}</h3>
                      <p className="home-landing-product-description">{product.description || 'Temukan detail motif dan pilihan ukuran di halaman produk.'}</p>
                      <div className="home-landing-product-bottom">
                        <strong>{minPrice === null ? 'Harga tersedia di katalog' : formatRupiah(minPrice)}</strong>
                        <Link to={`/pesan?produk=${encodeURIComponent(product.id)}`} aria-label={`Pilih ${product.name}`}>Pilih produk <span aria-hidden="true">→</span></Link>
                      </div>
                    </div>
                  </article>
                )
              })}
            </div>
          ) : (
            <div className="home-landing-empty-category">
              <p>Produk pilihan akan tampil di sini setelah katalog tersedia.</p>
              <Link className="home-landing-featured-button home-landing-text-button" to="/katalog">Buka katalog <span aria-hidden="true">→</span></Link>
            </div>
          )}
        </div>

        <section className="home-landing-howto-wrap">
          <div className="home-landing-container">
            <div className="home-landing-section-heading home-landing-howto-heading">
              <div>
                <p className="home-landing-eyebrow">PESAN DENGAN MUDAH</p>
                <h2>Bagaimana cara memesan?</h2>
                <p>Ikuti tiga langkah sederhana untuk memulai pesanan Anda.</p>
              </div>
              <Link className="home-landing-featured-button home-landing-text-button home-landing-featured-button--dark" to="/jelajahi">
                Informasi lebih lanjut <span aria-hidden="true">→</span>
              </Link>
            </div>

            <div className="home-landing-steps">
              <article className="home-landing-step-card home-landing-step-card--catalog">
                <span className="home-landing-step-number">01</span>
                <span className="home-landing-step-icon" aria-hidden="true">
                  <svg viewBox="0 0 24 24" focusable="false"><circle cx="10.8" cy="10.8" r="6.1" /><path d="m15.3 15.3 4.1 4.1" /></svg>
                </span>
                <h3>Pilih produk</h3>
                <p>Buka katalog dan temukan jenis batik yang Anda inginkan.</p>
                <Link to="/katalog">Buka katalog <span aria-hidden="true">→</span></Link>
              </article>
              <article className="home-landing-step-card home-landing-step-card--selection">
                <span className="home-landing-step-number">02</span>
                <span className="home-landing-step-icon" aria-hidden="true">
                  <svg viewBox="0 0 24 24" focusable="false"><path d="M4 7h16M7 4v6M17 4v6M5 13h14v7H5z" /><path d="M9 16h6" /></svg>
                </span>
                <h3>Tentukan pilihan</h3>
                <p>Pilih motif, ukuran, dan jumlah sesuai stok yang tersedia.</p>
                <Link to="/pesan">Pilih detail pesanan <span aria-hidden="true">→</span></Link>
              </article>
              <article className="home-landing-step-card home-landing-step-card--cart">
                <span className="home-landing-step-number">03</span>
                <span className="home-landing-step-icon" aria-hidden="true">
                  <svg viewBox="0 0 24 24" focusable="false"><path d="M3 4h2l2.1 10.2a2 2 0 0 0 2 1.6h8.2a2 2 0 0 0 1.9-1.4L21 8H6" /><circle cx="10" cy="20" r="1.2" /><circle cx="18" cy="20" r="1.2" /></svg>
                </span>
                <h3>Periksa keranjang</h3>
                <p>Periksa kembali pilihan Anda sebelum melanjutkan pemesanan.</p>
                <Link to="/keranjang">Lihat keranjang <span aria-hidden="true">→</span></Link>
              </article>
            </div>
          </div>
        </section>

        <section className="home-landing-contact-wrap" aria-label="Hubungi admin dan lokasi Ononan Batik">
          <div className="home-landing-container">
            <div className="home-landing-section-heading home-landing-contact-heading">
              <div>
                <p className="home-landing-eyebrow">KAMI SIAP MEMBANTU</p>
                <h2>Butuh bantuan atau ingin berkunjung?</h2>
                <p>Hubungi admin untuk informasi pesanan, atau temukan lokasi toko Ononan Batik.</p>
              </div>
            </div>

            <div className="home-landing-contact-grid">
              <article className="home-landing-contact-card home-landing-contact-card--whatsapp">
                <p className="home-landing-contact-kicker">HUBUNGI ADMIN</p>
                <h3>Sudah memesan?</h3>
                <p className="home-landing-contact-description">
                  Jika Anda sudah memesan dan ingin menanyakan status atau detail pesanan,
                  silakan hubungi admin Ononan Batik melalui WhatsApp.
                </p>
                <a
                  className="home-landing-whatsapp-button"
                  href={getWhatsAppOrderUrl(
                    businessProfile.whatsapp_number,
                    'Halo Admin Ononan Batik, saya sudah melakukan pemesanan dan ingin menanyakan detail pesanan saya.',
                  ) || undefined}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={`Hubungi admin Ononan Batik melalui WhatsApp ${businessProfile.whatsapp_display}`}
                >
                  <SocialIcon type="whatsapp" />
                  <span className="home-landing-whatsapp-copy">
                    <strong>Hubungi Admin via WhatsApp</strong>
                    <small>{businessProfile.whatsapp_display}</small>
                  </span>
                  <span className="home-landing-contact-arrow" aria-hidden="true">↗</span>
                </a>
              </article>

              <article className="home-landing-contact-card home-landing-contact-card--location">
                <p className="home-landing-contact-kicker">LOKASI TOKO</p>
                <h3>Ingin datang langsung ke Ononan Batik?</h3>
                <p className="home-landing-contact-description">Silakan kunjungi kami di alamat berikut:</p>
                <address>{businessProfile.address || DEFAULT_PUBLIC_BUSINESS_PROFILE.address}</address>
                {safeGoogleMapsUrl(businessProfile.google_maps_url) ? (
                  <a
                    className="home-landing-map-button"
                    href={safeGoogleMapsUrl(businessProfile.google_maps_url)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                      <path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z" />
                      <circle cx="12" cy="10" r="2.5" />
                    </svg>
                    <span>Lihat lokasi di Google Maps</span>
                    <span aria-hidden="true">↗</span>
                  </a>
                ) : (
                  <span className="home-landing-map-unavailable">Tautan lokasi belum diatur.</span>
                )}
              </article>
            </div>
          </div>
        </section>

      </section>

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

  const googleMapsUrl = safeGoogleMapsUrl(businessProfile.google_maps_url)
  const googleMapsEmbedUrl = googleMapsUrl
    ? buildGoogleMapsEmbedUrl(googleMapsUrl, businessProfile.address)
    : ''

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
              <p>Senin–Sabtu, {businessProfile.open_time.replace(':', '.')}–{businessProfile.close_time.replace(':', '.')} WIB</p>
              <small className="profile-operating-note">Minggu tutup. Libur nasional atau tanggal merah tetap buka.</small>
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

        {googleMapsUrl && googleMapsEmbedUrl && (
          <section className="profile-location-section" aria-label="Lokasi Ononan Batik di Google Maps">
            <div className="profile-location-copy">
              <span className="panel-kicker">KUNJUNGI KAMI</span>
              <h2>Temukan lokasi Ononan Batik.</h2>
              <p>Ingin datang langsung? Lihat lokasi toko kami di peta, lalu buka Google Maps untuk melihat lokasi dan petunjuk arah.</p>
              <p className="profile-location-address">{businessProfile.address || DEFAULT_PUBLIC_BUSINESS_PROFILE.address}</p>
            </div>
            <div className="profile-map-card">
              <div className="profile-map-frame">
                <iframe
                  src={googleMapsEmbedUrl}
                  title="Pratinjau peta lokasi Ononan Batik"
                  loading="lazy"
                  referrerPolicy="no-referrer-when-downgrade"
                  tabIndex={-1}
                  aria-hidden="true"
                />
                <a
                  className="profile-map-open-overlay"
                  href={googleMapsUrl}
                  target="_blank"
                  rel="noreferrer"
                  aria-label="Buka lokasi Ononan Batik di Google Maps"
                >
                  <span>Buka di Google Maps <span aria-hidden="true">↗</span></span>
                </a>
              </div>
              <a className="profile-map-footer" href={googleMapsUrl} target="_blank" rel="noreferrer">
                <span className="profile-map-footer-icon"><ProfileInfoIcon kind="pin" /></span>
                <span className="profile-map-footer-copy"><strong>Ononan Batik</strong><small>{businessProfile.address || DEFAULT_PUBLIC_BUSINESS_PROFILE.address}</small></span>
                <span className="profile-map-footer-arrow" aria-hidden="true">↗</span>
              </a>
            </div>
          </section>
        )}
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

function CatalogSearchEmptyState({ query, onClear }: { query: string; onClear: () => void }) {
  return (
    <section className="catalog-search-empty-state" role="status" aria-live="polite">
      <div className="catalog-search-empty-art" aria-hidden="true">
        <svg viewBox="0 0 220 160" fill="none">
          <path d="M105 44c0-7 5-12 11-12s11 5 11 11c0 5-4 8-11 11v8" />
          <path d="m35 96 80-39 78 39c6 3 4 11-3 11H39c-7 0-10-8-4-11Z" />
          <path d="M66 107v7m97-7v7" />
          <circle cx="157" cy="104" r="25" />
          <path d="m175 122 19 19" />
          <path d="M143 104h28M157 90v28" className="catalog-search-empty-detail" />
        </svg>
      </div>
      <p className="catalog-search-empty-kicker">PENCARIAN KATALOG</p>
      <h2>Produk tidak ditemukan</h2>
      <p className="catalog-search-empty-copy">Tidak ada produk yang cocok dengan “{query}”. Coba kata kunci lain atau hapus pencarian.</p>
      <button type="button" className="button button-secondary" onClick={onClear}>Hapus pencarian</button>
    </section>
  )
}

function CatalogPage({ bestSeller = false }: { bestSeller?: boolean }) {
  const [products, setProducts] = useState<CatalogProduct[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [bestSellerError, setBestSellerError] = useState<string | null>(null)
  const [bestSellerStats, setBestSellerStats] = useState<BestSellerStat[]>([])
  const [showSoldCount, setShowSoldCount] = useState(true)
  const [searchTerm, setSearchTerm] = useState('')

  useEffect(() => {
    let cancelled = false

    async function loadCatalogAndBestSellers() {
      setLoading(true)
      setError(null)
      setBestSellerError(null)
      try {
        const [productResult, statsResult, soldCountVisibility] = await Promise.all([
          bestSeller
            ? Promise.resolve({ products: [] as CatalogProduct[], error: null as string | null })
            : fetchPublicProducts(),
          fetchBestSellerStats(),
          fetchPublicSoldCountVisibility(),
        ])
        if (cancelled) return
        setProducts(productResult.products)
        setError(productResult.error)
        setBestSellerStats(statsResult.stats)
        setBestSellerError(statsResult.error)
        setShowSoldCount(soldCountVisibility)
      } catch (err: unknown) {
        if (cancelled) return
        console.error('Gagal memuat katalog/best seller:', err)
        if (bestSeller) setBestSellerError('Data best seller belum dapat dimuat. Pastikan SQL best seller sudah dijalankan di Supabase.')
        else setError('Katalog belum dapat dimuat.')
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    void loadCatalogAndBestSellers()
    return () => { cancelled = true }
  }, [bestSeller])

  const bestSellerProducts = getTopBestSellerProducts(bestSellerStats)
  const bestSellerProductIds = new Set(bestSellerProducts.map((product) => product.product_id))

  const normalizedSearch = searchTerm.trim().toLocaleLowerCase('id-ID')
  const filteredProducts = !normalizedSearch
    ? products
    : products.filter((product) => {
        const searchableText = [
          product.name,
          product.description ?? '',
          product.category?.name ?? '',
          ...product.variants.flatMap((variant) => [variant.variant_name, variant.sku ?? '']),
        ].join(' ').toLocaleLowerCase('id-ID')
        return searchableText.includes(normalizedSearch)
      })

  // Kelompokkan hasil pencarian berdasarkan kategori produk.
  // Produk tanpa kategori tetap ditampilkan dalam kelompok tersendiri.
  const productsByCategory = filteredProducts.reduce<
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

      {!bestSeller && !loading && !error && products.length > 0 && (
        <section className="catalog-search-section" aria-label="Pencarian produk">
          <label className="catalog-search-label" htmlFor="customer-catalog-search">Cari koleksi</label>
          <div className="catalog-search-control">
            <SearchIcon className="catalog-search-icon" />
            <input
              id="customer-catalog-search"
              type="text"
              value={searchTerm}
              onChange={(event) => setSearchTerm(event.target.value)}
              placeholder="Search produk, motif, kategori..."
              autoComplete="off"
              aria-describedby="catalog-search-count"
            />
            {searchTerm && (
              <button type="button" className="catalog-search-clear" onClick={() => setSearchTerm('')} aria-label="Hapus pencarian">×</button>
            )}
          </div>
          <p id="catalog-search-count" className="catalog-search-count">
            {normalizedSearch ? `${filteredProducts.length} dari ${products.length} produk ditemukan` : `${products.length} koleksi tersedia`}
          </p>
        </section>
      )}

      {loading ? (
        <section className="catalog-state" role="status">
          <h2>{bestSeller ? 'Memuat koleksi terlaris...' : 'Memuat koleksi batik...'}</h2>
          <p>Sedang mengambil data produk dan penjualan yang valid.</p>
        </section>
      ) : bestSeller ? bestSellerError ? (
        <section className="catalog-state" role="alert">
          <h2>Best seller belum dapat dimuat.</h2>
          <p>Pastikan SQL best seller sudah dijalankan di Supabase.</p>
          <small>{bestSellerError}</small>
        </section>
      ) : bestSellerProducts.length === 0 ? (
        <section className="catalog-state" role="status">
          <h2>Belum ada produk terlaris.</h2>
          <p>Produk akan muncul setelah ada transaksi lunas yang diakui dalam laporan penjualan.</p>
        </section>
      ) : (
        <section className="public-best-seller-grid" aria-label="Tiga produk terlaris">
          {bestSellerProducts.map((seller, index) => {
            const productImagePath = seller.product_image_path || seller.topVariant?.variant_image_path || null
            return (
              <article className="public-best-seller-card" key={seller.product_id}>
                <div className="public-best-seller-product-photo">
                  {productImagePath ? (
                    <img src={getProductImageUrl(productImagePath)} alt={seller.product_name} loading="lazy" />
                  ) : (
                    <div className="public-best-seller-placeholder"><strong>ONONAN BATIK</strong><small>Foto produk belum tersedia</small></div>
                  )}
                  <span className="best-seller-label">TOP {index + 1} · BEST SELLER</span>
                </div>
                <div className="public-best-seller-content">
                  <span className="product-category">PRODUK TERLARIS</span>
                  <h2>{seller.product_name}</h2>
                  {showSoldCount && <p className="public-best-seller-count">Terjual {seller.product_total_sold.toLocaleString('id-ID')} unit</p>}
                  {seller.topVariant ? (
                    <div className="public-best-seller-motif">
                      <p className="public-best-seller-motif-kicker">MOTIF TERLARIS</p>
                      {seller.topVariant.variant_image_path ? (
                        <img src={getProductImageUrl(seller.topVariant.variant_image_path)} alt={`${seller.product_name} — ${seller.topVariant.variant_name}`} loading="lazy" />
                      ) : (
                        <div className="public-best-seller-motif-placeholder">Foto motif belum tersedia</div>
                      )}
                      <strong>{seller.topVariant.variant_name}</strong>
                      {showSoldCount && <small>Terjual {seller.topVariant.variant_total_sold.toLocaleString('id-ID')} unit</small>}
                    </div>
                  ) : <p className="public-best-seller-motif-empty">Motif terlaris belum tersedia.</p>}
                  <Link className="button button-primary product-button" to={`/pesan?produk=${encodeURIComponent(seller.product_id)}`}>
                    Pilih Motif <span aria-hidden="true">→</span>
                  </Link>
                </div>
              </article>
            )
          })}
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
      ) : normalizedSearch && filteredProducts.length === 0 ? (
        <CatalogSearchEmptyState query={searchTerm.trim()} onClear={() => setSearchTerm('')} />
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

            // Produk yang sudah memakai inventori ukuran harus membaca stok dari
            // product_variant_sizes. stock_quantity pada product_variants adalah
            // stok model lama dan bisa menjadi 0 setelah stok dipindahkan ke ukuran.
            // Jangan menjumlahkan keduanya agar stok tidak terhitung dua kali.
            const getVariantAvailableStock = (variant: (typeof variants)[number]) => {
              const configuredSizes = variant.sizes ?? []
              if (configuredSizes.length > 0) {
                return configuredSizes
                  .filter((size) => size.is_active)
                  .reduce(
                    (total, size) => total + Math.max(0, Number(size.stock_quantity) || 0),
                    0,
                  )
              }
              return Math.max(0, Number(variant.stock_quantity) || 0)
            }

            const stock = variants.reduce(
              (total, variant) => total + getVariantAvailableStock(variant),
              0,
            )

            const lowStock = variants.some((variant) => {
              const configuredSizes = variant.sizes ?? []
              if (configuredSizes.length > 0) {
                return configuredSizes.some((size) => {
                  const sizeStock = Math.max(0, Number(size.stock_quantity) || 0)
                  const threshold = Math.max(0, Number(size.low_stock_threshold) || 0)
                  return size.is_active && sizeStock > 0 && sizeStock <= threshold
                })
              }
              const legacyStock = Math.max(0, Number(variant.stock_quantity) || 0)
              const legacyThreshold = Math.max(0, Number(variant.low_stock_threshold) || 0)
              return legacyStock > 0 && legacyStock <= legacyThreshold
            })

            const images = [...product.images].sort(
              (a, b) =>
                Number(b.is_primary) - Number(a.is_primary) ||
                a.sort_order - b.sort_order,
            )

            const mainImage = images[0]
            const firstMotifWithImage = variants.find((variant) => variant.variant_image_path)
            const catalogImageUrl = mainImage
              ? getProductImageUrl(mainImage.storage_path)
              : firstMotifWithImage?.variant_image_path
                ? getProductImageUrl(firstMotifWithImage.variant_image_path)
                : null
            const catalogImageAlt = mainImage?.alt_text
              || (firstMotifWithImage ? `${product.name} — ${firstMotifWithImage.variant_name}` : product.name)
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
                  {catalogImageUrl ? (
                    <img
                      src={catalogImageUrl}
                      alt={catalogImageAlt}
                      loading="lazy"
                    />
                  ) : (
                    <div className="product-photo-placeholder">
                      <span>ONONAN BATIK</span>
                      <small>Foto produk belum tersedia</small>
                    </div>
                  )}

                  {bestSellerProductIds.has(product.id) ? (
                    <span className="best-seller-label">BEST SELLER</span>
                  ) : product.is_featured ? (
                    <span className="best-seller-label">PRODUK UNGGULAN</span>
                  ) : null}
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
  const [selectedSizeId, setSelectedSizeId] = useState('')
  const [bestSellerStats, setBestSellerStats] = useState<BestSellerStat[]>([])
  const [showSoldCount, setShowSoldCount] = useState(true)
  const [businessProfile, setBusinessProfile] = useState(DEFAULT_PUBLIC_BUSINESS_PROFILE)

  useEffect(() => {
    let active = true
    fetchPublicBusinessProfile().then((profile) => { if (active) setBusinessProfile(profile) })
    return () => { active = false }
  }, [])

  useEffect(() => {
    let active = true
    Promise.all([fetchBestSellerStats(), fetchPublicSoldCountVisibility()])
      .then(([statsResult, soldCountVisibility]) => {
        if (!active) return
        setBestSellerStats(statsResult.stats)
        setShowSoldCount(soldCountVisibility)
      })
      .catch((err: unknown) => console.warn('Status best seller belum dapat dimuat:', err))
    return () => { active = false }
  }, [])

  /* eslint-disable react-hooks/set-state-in-effect -- URL product changes reset the old form while the next product loads. */
  useEffect(() => {
    let cancelled = false
    // Reset the product form when the product query changes; this is intentional route-synchronization.
    setSubmitError(null)
    setRequestedSize('')
    setSelectedSizeId('')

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
          (variant) => variant.is_active && (
            variant.sizes?.some((size) => size.is_active && size.stock_quantity > 0)
            || (!variant.sizes?.length && variant.stock_quantity > 0)
          ),
        )
        setSelectedVariantId(firstAvailable?.id ?? '')
        const firstSize = firstAvailable?.sizes?.find((size) => size.is_active && size.stock_quantity > 0)
        setSelectedSizeId(firstSize?.id ?? '')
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
  /* eslint-enable react-hooks/set-state-in-effect */

  const activeVariants = product?.variants.filter((variant) => variant.is_active) ?? []
  // Promote only the configured top-selling motifs. All remaining motifs keep
  // the admin's creation order supplied by the catalog query.
  const soldMotifsForProduct = product
    ? bestSellerStats
        .filter((item) => item.product_id === product.id && item.variant_total_sold > 0)
        .sort((a, b) => b.variant_total_sold - a.variant_total_sold
          || a.variant_name.localeCompare(b.variant_name, 'id')
          || a.variant_id.localeCompare(b.variant_id))
    : []
  // Kuota label BEST SELLER diatur untuk masing-masing produk dari menu Produk & Stok.
  // Nilai tetap dibatasi 1–10; hanya motif yang benar-benar pernah terjual yang diberi label.
  const productMotifBadgeCount = Math.max(
    1,
    Math.min(10, Math.floor(Number(product?.best_seller_motif_badge_count) || 1)),
  )
  const topMotifRanks = new Map<string, number>(
    soldMotifsForProduct
      .slice(0, productMotifBadgeCount)
      .map((item, index): [string, number] => [item.variant_id, index]),
  )
  const variants = [...activeVariants].sort((a, b) => {
    const aRank = topMotifRanks.get(a.id)
    const bRank = topMotifRanks.get(b.id)
    if (aRank !== undefined && bRank !== undefined) return aRank - bRank
    if (aRank !== undefined) return -1
    if (bRank !== undefined) return 1
    return 0
  })
  const variantHasAvailableStock = (variant: (typeof variants)[number]) =>
    variant.sizes?.length
      ? variant.sizes.some((size) => size.is_active && size.stock_quantity > 0)
      : variant.stock_quantity > 0
  const selectedVariant = variants.find((variant) => variant.id === selectedVariantId)
    ?? variants.find(variantHasAvailableStock)
    ?? null
  const activeSizes = selectedVariant?.sizes?.filter((size) => size.is_active) ?? []
  const hasConfiguredSizes = (selectedVariant?.sizes?.length ?? 0) > 0
  const selectedSize = activeSizes.find((size) => size.id === selectedSizeId) ?? null
  const availableStock = hasConfiguredSizes ? (selectedSize?.stock_quantity ?? 0) : (selectedVariant?.stock_quantity ?? 0)
  const numericQuantity = Number(quantity)
  const validQuantity = Number.isInteger(numericQuantity)
    && numericQuantity >= 1
    && numericQuantity <= 99
    && Boolean(selectedVariant)
    && numericQuantity <= availableStock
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
    const sizeLabel = hasConfiguredSizes ? selectedSize?.size_label ?? '' : requestedSize.trim()
    if (hasConfiguredSizes && !selectedSize) {
      setSubmitError('Pilih ukuran yang masih tersedia untuk motif ini.')
      return
    }
    if (!hasConfiguredSizes && !requestedSize.trim()) {
      setSubmitError('Isi ukuran atau keterangan ukuran produk ini.')
      return
    }

    const existing = readCustomerCart()
    const cartKeyMatches = (line: CustomerCartLine) => hasConfiguredSizes
      ? line.variant_id === selectedVariant.id && line.size_id === selectedSize?.id
      : line.variant_id === selectedVariant.id && !line.size_id
    const quantityAlreadyInCart = existing.filter(cartKeyMatches).reduce((total, line) => total + line.quantity, 0)
    if (quantityAlreadyInCart + numericQuantity > availableStock) {
      setSubmitError(`Keranjang sudah berisi ${quantityAlreadyInCart} unit untuk ukuran ini, sedangkan stok tersedia ${availableStock}. Kurangi jumlah sebelum menambahkan.`)
      return
    }

    const sameLineIndex = existing.findIndex((line) =>
      line.product_id === product.id &&
      line.variant_id === selectedVariant.id &&
      (hasConfiguredSizes ? line.size_id === selectedSize?.id : !line.size_id && line.requested_size.trim().toLocaleLowerCase('id-ID') === sizeLabel.toLocaleLowerCase('id-ID')),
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
        requested_size: sizeLabel,
        size_id: hasConfiguredSizes ? selectedSize?.id ?? null : null,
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
      ) : variants.length === 0 || !variants.some(variantHasAvailableStock) ? (
        <section className="information-panel order-panel">
          <span className="panel-kicker">PRODUK PILIHAN</span>
          <h2>{product.name}</h2>
          <p>Maaf, produk ini sedang tidak tersedia atau stoknya habis.</p>
          <Link className="button button-primary" to="/katalog">Pilih produk lain</Link>
        </section>
      ) : (
        <form className="checkout-form" onSubmit={handleAddToCart}>
          <div className="checkout-form-fields information-panel order-panel">
            <div className="checkout-operating-notice" role="note">
              <span className="checkout-operating-notice-icon" aria-hidden="true">!</span>
              <div><strong>Informasi jam operasional</strong><p>Pesanan yang tercatat di luar jam operasional akan dikonfirmasi pada saat jam operasional dibuka. Jam buka: Senin–Sabtu, {businessProfile.open_time.replace(':', '.')}–{businessProfile.close_time.replace(':', '.')} WIB. Minggu tutup.</p></div>
            </div>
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

            <div className="checkout-field">
              <span>Pilih motif *</span>
              <div className="checkout-motif-grid" role="group" aria-label="Pilihan motif produk">
                {variants.map((variant) => {
                  const isSelected = selectedVariant?.id === variant.id
                  const motifStat = bestSellerStats.find((item) => item.variant_id === variant.id)
                  return (
                    <button
                      type="button"
                      key={variant.id}
                      className={`checkout-motif-card${isSelected ? ' is-selected' : ''}`}
                      aria-pressed={isSelected}
                      disabled={variant.sizes?.length
                        ? !variant.sizes.some((size) => size.is_active && size.stock_quantity > 0)
                        : variant.stock_quantity < 1}
                      onClick={() => {
                        setSelectedVariantId(variant.id)
                        const firstSize = variant.sizes?.find((size) => size.is_active && size.stock_quantity > 0)
                        setSelectedSizeId(firstSize?.id ?? '')
                        setRequestedSize('')
                        setQuantity('1')
                        setSubmitError(null)
                      }}
                    >
                      <span className="checkout-motif-card-photo">
                        {variant.variant_image_path ? (
                          <img
                            className="checkout-motif-card-image"
                            src={getProductImageUrl(variant.variant_image_path)}
                            alt={`Motif ${variant.variant_name}`}
                            loading="lazy"
                          />
                        ) : (
                          <span className="checkout-motif-card-placeholder">
                            <strong>ONONAN BATIK</strong>
                            <small>Foto motif belum tersedia</small>
                          </span>
                        )}
                        {topMotifRanks.has(variant.id) && <span className="best-seller-motif-badge">BEST SELLER</span>}
                      </span>
                      <span className="checkout-motif-card-name">{variant.variant_name}</span>
                      <strong className="checkout-motif-card-price">{formatRupiah(Number(variant.price))}</strong>
                      {showSoldCount && (motifStat?.variant_total_sold ?? 0) > 0 && (
                        <small className="best-seller-sold-count">Terjual {motifStat?.variant_total_sold.toLocaleString('id-ID')}</small>
                      )}
                      <small className="checkout-motif-card-stock">
                        {variant.sizes?.length
                          ? `Stok ${variant.sizes.filter((size) => size.is_active).reduce((sum, size) => sum + size.stock_quantity, 0)}`
                          : variant.stock_quantity > 0 ? `Stok ${variant.stock_quantity}` : 'Stok habis'}
                      </small>
                    </button>
                  )
                })}
              </div>
              <small className="checkout-field-help">Pilih kartu motif yang gambarnya sesuai dengan kain yang ingin dipesan. Motif tanpa foto akan ditandai sampai admin mengunggah gambarnya.</small>
            </div>

            <div className="checkout-quantity-row">
              <label className="checkout-field">
                <span>Jumlah *</span>
                <input
                  type="number"
                  min="1"
                  max={Math.min(99, Math.max(0, availableStock))}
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

            {hasConfiguredSizes ? (
              <div className="checkout-field">
                <span>Pilih ukuran *</span>
                <div className="checkout-size-grid" role="group" aria-label="Pilihan ukuran">
                  {activeSizes.map((size) => {
                    const available = size.stock_quantity > 0
                    const selected = selectedSizeId === size.id
                    return (
                      <button
                        key={size.id}
                        type="button"
                        className={`checkout-size-option${selected ? ' is-selected' : ''}${!available ? ' is-sold-out' : ''}`}
                        aria-pressed={selected}
                        disabled={!available}
                        onClick={() => { setSelectedSizeId(size.id); setQuantity('1'); setSubmitError(null) }}
                      >
                        <strong>{size.size_label}</strong>
                        <small>{available ? `Stok ${size.stock_quantity}` : 'Habis'}</small>
                      </button>
                    )
                  })}
                </div>
                <small className="checkout-field-help">Ukuran yang tidak tersedia tetap ditampilkan dengan status Habis dan tidak dapat dipilih.</small>
              </div>
            ) : (
              <label className="checkout-field">
                <span>Ukuran produk *</span>
                <input type="text" value={requestedSize} onChange={(event) => setRequestedSize(event.target.value)} maxLength={150} required placeholder="Contoh: 2,1 x 1,1 meter" />
                <small className="checkout-field-help">Produk ini belum memiliki pilihan ukuran yang diatur admin. Isi ukuran sesuai informasi produk.</small>
              </label>
            )}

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
              <strong>{hasConfiguredSizes ? selectedSize?.size_label || 'Pilih ukuran' : requestedSize.trim() || 'Belum diisi'}</strong>
            </div>
            <div className="checkout-status-row">
              <span>Subtotal item</span>
              <strong>{validQuantity ? formatRupiah(subtotal) : 'Periksa jumlah'}</strong>
            </div>
            <div className="checkout-notice">
              Ini belum membuat pesanan. Pilihan akan masuk ke keranjang; ongkos kirim dan pembayaran dikonfirmasi setelah Anda checkout.
            </div>
            <button className="button button-primary checkout-submit" type="submit" disabled={!selectedVariant || !validQuantity || (hasConfiguredSizes ? !selectedSize : !requestedSize.trim())}>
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


type OrderReceiptItem = {
  productName: string
  variantName: string | null
  sku?: string | null
  quantity: number
  unitPrice: number | string
  lineTotal: number | string
  requestedSize?: string
}

type OnlineOrderReceiptProps = {
  orderNumber: string
  createdAt: string
  customerName: string
  customerPhone: string | null
  customerAddress: string | null
  paymentMethod: string
  subtotal: number | string
  shippingCost: number | string
  totalAmount: number | string
  shippingConfirmed: boolean
  paymentStatus: string
  fulfillmentStatus: string
  rejectionReason: string | null
  notes?: string | null
  items: OrderReceiptItem[]
}

function OnlineOrderReceipt(props: OnlineOrderReceiptProps) {
  const rejected = props.fulfillmentStatus === 'cancelled' && Boolean(props.rejectionReason)
  const cancelled = props.fulfillmentStatus === 'cancelled' && !props.rejectionReason
  const confirmed = props.paymentStatus === 'paid'
  const completed = props.fulfillmentStatus === 'completed'
  const tone = rejected || cancelled ? 'rejected' : confirmed ? 'confirmed' : 'pending'
  const statusText = rejected
    ? '✕ PESANAN DITOLAK'
    : cancelled
      ? 'PESANAN DIBATALKAN'
      : confirmed
        ? completed ? '✓ PESANAN SELESAI' : props.fulfillmentStatus === 'shipped' ? '✓ PESANAN LUNAS · BARANG SEDANG DIANTAR' : '✓ PESANAN LUNAS'
        : 'PEMESANAN BERHASIL DICATAT · MENUNGGU KONFIRMASI ADMIN'

  return (
    <section className={`online-receipt-print-area order-receipt-${tone}`} aria-label="Nota pemesanan Ononan Batik">
      <div className="online-receipt-header">
        <div>
          <p className="online-receipt-brand">ONONAN BATIK</p>
          <h2>Nota Pemesanan</h2>
          <p className="online-receipt-subtitle">Pemesanan online · Simpan nota ini untuk konfirmasi melalui WhatsApp</p>
        </div>
        <div className="online-receipt-order-meta">
          <span>Nomor pesanan</span>
          <strong>{props.orderNumber}</strong>
          <span>{new Date(props.createdAt).toLocaleString('id-ID')}</span>
        </div>
      </div>

      <div className={`order-receipt-status ${tone}`}>{statusText}</div>

      {rejected && props.rejectionReason && (
        <div className="order-receipt-rejection"><strong>Alasan penolakan</strong><p>{props.rejectionReason}</p></div>
      )}

      <div className="order-receipt-customer">
        <div><span>Nama pelanggan</span><strong>{props.customerName || '—'}</strong></div>
        <div><span>WhatsApp pelanggan</span><strong>{props.customerPhone || '—'}</strong></div>
        <div className="order-receipt-address"><span>Alamat pengiriman</span><strong>{props.customerAddress || '—'}</strong></div>
      </div>

      <div className="online-receipt-table-wrap">
        <table className="online-receipt-table">
          <thead><tr><th>Produk</th><th>Harga</th><th>Jumlah</th><th>Subtotal</th></tr></thead>
          <tbody>
            {props.items.map((item, index) => (
              <tr key={`${props.orderNumber}-${index}`}>
                <td><strong>{item.productName}</strong><small>{item.variantName || 'Default'}{item.sku ? ` · ${item.sku}` : ''}{item.requestedSize ? ` · Ukuran: ${item.requestedSize}` : ''}</small></td>
                <td>{formatRupiah(Number(item.unitPrice))}</td>
                <td>{item.quantity}</td>
                <td>{formatRupiah(Number(item.lineTotal))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="online-receipt-total-list">
        <div><span>Subtotal produk</span><strong>{formatRupiah(Number(props.subtotal))}</strong></div>
        <div><span>Ongkos kirim</span><strong>{props.shippingConfirmed ? formatRupiah(Number(props.shippingCost)) : rejected || cancelled ? 'Tidak ditetapkan' : 'Menunggu konfirmasi admin'}</strong></div>
        <div className="online-receipt-grand-total"><span>{props.shippingConfirmed ? 'Total akhir' : rejected || cancelled ? 'Subtotal produk (pesanan tidak diproses)' : 'Total sementara'}</span><strong>{props.shippingConfirmed ? formatRupiah(Number(props.totalAmount)) : formatRupiah(Number(props.subtotal))}</strong></div>
      </div>

      <div className="online-receipt-payment-meta">
        <div><span>Metode pembayaran</span><strong>{props.paymentMethod === 'bank_transfer' ? 'Transfer bank' : props.paymentMethod}</strong></div>
        <div><span>Status pesanan</span><strong>{confirmed ? 'Lunas · dikonfirmasi admin via WhatsApp' : rejected || cancelled ? 'Tidak diproses' : 'Menunggu konfirmasi admin'}</strong></div>
      </div>

      {props.notes && <div className="order-receipt-notes"><strong>Catatan pesanan</strong><p>{props.notes}</p></div>}
      <p className="online-receipt-thanks">Terima kasih telah memesan di Ononan Batik.</p>
      <p className="online-receipt-footnote">Nota ini adalah bukti pencatatan pesanan website. Pesanan dinyatakan lunas setelah admin memastikan pembayaran diterima dan menyimpan konfirmasi di website.</p>
      <div className="online-receipt-screen-actions">
        <button className="button button-primary" type="button" onClick={() => window.print()}>Cetak Nota / Simpan PDF</button>
        <span>Pilih “Save as PDF” pada jendela cetak untuk menyimpan nota.</span>
      </div>
    </section>
  )
}

function getWhatsAppOrderUrl(phone: string, message: string) {
  const digits = phone.replace(/\D/g, '')
  return digits.length >= 8 ? `https://wa.me/${digits}?text=${encodeURIComponent(message)}` : ''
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
  const paymentMethod: OnlinePaymentMethod = 'bank_transfer'
  const [businessProfile, setBusinessProfile] = useState(DEFAULT_PUBLIC_BUSINESS_PROFILE)
  const [notes, setNotes] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [createdOrder, setCreatedOrder] = useState<CreatedOnlineOrder | null>(null)
  const [submittedItems, setSubmittedItems] = useState<OrderReceiptItem[]>([])

  useEffect(() => {
    let active = true
    fetchPublicBusinessProfile().then((profile) => { if (active) setBusinessProfile(profile) })
    return () => { active = false }
  }, [])
  

  const productIdsKey = [...new Set(lines.map((line) => line.product_id))].sort().join('|')

  /* eslint-disable react-hooks/set-state-in-effect -- Cart changes trigger remote product loading and its loading indicator. */
  useEffect(() => {
    let cancelled = false
    if (!productIdsKey) {
      // The empty-cart view does not use product loading state or cached product details.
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
  /* eslint-enable react-hooks/set-state-in-effect */

  const displayLines = lines.map((line, index) => {
    const product = productsById[line.product_id] ?? null
    const variant = product?.variants.find((item) => item.id === line.variant_id && item.is_active) ?? null
    const mainImage = product ? [...product.images].sort(
      (a, b) => Number(b.is_primary) - Number(a.is_primary) || a.sort_order - b.sort_order,
    )[0] : null
    const cartImageUrl = variant?.variant_image_path
      ? getProductImageUrl(variant.variant_image_path)
      : mainImage
        ? getProductImageUrl(mainImage.storage_path)
        : null
    const cartImageAlt = variant?.variant_image_path
      ? `${product?.name || 'Produk'} — ${variant.variant_name}`
      : mainImage?.alt_text || product?.name || 'Foto produk'
    const size = variant?.sizes?.find((item) => item.id === line.size_id && item.is_active) ?? null
    return { ...line, index, product, variant, size, mainImage, cartImageUrl, cartImageAlt }
  })

  const inventoryTotals = new Map<string, number>()
  for (const line of displayLines) {
    const inventoryKey = line.size_id ? `size:${line.size_id}` : `variant:${line.variant_id}`
    inventoryTotals.set(inventoryKey, (inventoryTotals.get(inventoryKey) ?? 0) + line.quantity)
  }
  const stockProblem = displayLines.some((line) => {
    if (!line.variant) return false
    const inventoryKey = line.size_id ? `size:${line.size_id}` : `variant:${line.variant_id}`
    const available = line.size_id ? (line.size?.stock_quantity ?? -1) : line.variant.stock_quantity
    return available < 0 || (inventoryTotals.get(inventoryKey) ?? 0) > available
  })
  const unavailableItems = displayLines.some((line) =>
    !line.product ||
    !line.variant ||
    (line.size_id && !line.size) ||
    (!line.size_id && Boolean(line.variant?.sizes?.length)),
  )
  const subtotal = displayLines.reduce((total, line) => total + (line.variant ? Number(line.variant.price) * line.quantity : 0), 0)
  const cartReady = lines.length > 0 && !loadingProducts && !loadError && !stockProblem && !unavailableItems
  const checkoutWhatsAppMessage = createdOrder
    ? `Halo Admin Ononan Batik, saya ingin konfirmasi pesanan ${createdOrder.order_number}.\nNama: ${customerName.trim()}\nSubtotal produk: ${formatRupiah(Number(createdOrder.subtotal))}\nMohon bantu konfirmasi ongkos kirim dan total transfer. Saya akan mengirimkan nota pemesanan dari website.`
    : ''
  const checkoutWhatsAppUrl = createdOrder
    ? getWhatsAppOrderUrl(businessProfile.whatsapp_number, checkoutWhatsAppMessage)
    : ''

  function commitCart(next: CustomerCartLine[]) {
    saveCustomerCart(next)
    setLines(next)
    setSubmitError(null)
  }

  function updateLineQuantity(index: number, nextQuantity: number) {
    if (!Number.isInteger(nextQuantity) || nextQuantity < 1 || nextQuantity > 99) return
    const target = displayLines[index]
    if (!target?.variant) return
    const inventoryKey = target.size_id ? `size:${target.size_id}` : `variant:${target.variant_id}`
    const totalForInventory = inventoryTotals.get(inventoryKey) ?? 0
    const quantityForOthers = totalForInventory - target.quantity
    const available = target.size_id ? (target.size?.stock_quantity ?? 0) : target.variant.stock_quantity
    if (quantityForOthers + nextQuantity > available) {
      setSubmitError(`Stok untuk ${target.product?.name || 'produk ini'}${target.size ? ` ukuran ${target.size.size_label}` : ''} hanya ${available} unit. Jumlah di keranjang melebihi stok.`)
      return
    }
    commitCart(lines.map((line, lineIndex) => lineIndex === index ? { ...line, quantity: nextQuantity } : line))
  }

  async function removeLine(index: number) {
    const target = displayLines[index]
    if (!target) return
    const confirmed = await showAppConfirm({
      title: 'Hapus produk dari keranjang?',
      description: 'Apakah anda yakin ingin menghapus produk ini dari keranjang?',
      details: [`${target.product?.name || 'Produk'} · ${target.variant?.variant_name || 'Varian'} · ${target.requested_size}`],
      tone: 'danger',
      icon: 'trash',
      confirmLabel: 'Hapus',
      cancelLabel: 'Batal',
    })
    if (!confirmed) return
    commitCart(lines.filter((_, lineIndex) => lineIndex !== index))
  }

  async function handleCreateOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSubmitError(null)
    if (!cartReady) {
      setSubmitError('Periksa kembali stok dan ketersediaan setiap produk di keranjang.')
      return
    }

    const itemsByVariantAndSize = new Map<string, { variant_id: string; size_id: string | null; quantity: number }>()
    for (const line of displayLines) {
      const key = `${line.variant_id}:${line.size_id || 'legacy'}`
      const current = itemsByVariantAndSize.get(key)
      itemsByVariantAndSize.set(key, {
        variant_id: line.variant_id,
        size_id: line.size_id ?? null,
        quantity: (current?.quantity ?? 0) + line.quantity,
      })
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
        items: [...itemsByVariantAndSize.values()],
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

      rememberCustomerOrder(result.data.order_number, result.data.customer_access_token, result.data.created_at)
      seedCustomerOrderStatusSnapshot(result.data.order_number)
      setSubmittedItems(displayLines.map((line) => ({
        productName: line.product?.name || 'Produk',
        variantName: line.variant?.variant_name || 'Varian',
        sku: line.variant?.sku ?? null,
        quantity: line.quantity,
        unitPrice: Number(line.variant?.price) || 0,
        lineTotal: (Number(line.variant?.price) || 0) * line.quantity,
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

      {submitting && !createdOrder ? (
        <section className="information-panel order-panel" aria-live="polite">
          <OrderStatusLoading title="Menyimpan pesanan" description="Sedang menghubungi server dan mencatat pesanan. Indikator akan tetap tampil sampai server merespons." />
        </section>
      ) : null}

      {createdOrder ? (
        <section className="information-panel order-panel checkout-created order-flow-panel" role="status">
          <OrderStatusInline
            status="created"
            description="Pesanan berhasil dibuat. Silakan konfirmasi pesanan kepada admin melalui WhatsApp. Nota pemesanan tersedia langsung di bawah ini."
            orderNumber={createdOrder.order_number}
          >
            {checkoutWhatsAppUrl ? (
              <a className="button button-primary" href={checkoutWhatsAppUrl} target="_blank" rel="noreferrer">Konfirmasi via WhatsApp</a>
            ) : null}
            <a className="button button-secondary" href="#nota-pesanan">Lihat Nota</a>
            <Link className="button button-primary" to="/katalog">Beli Lagi</Link>
          </OrderStatusInline>
          <div id="nota-pesanan" className="order-receipt-section">
            <OnlineOrderReceipt
              orderNumber={createdOrder.order_number}
              createdAt={createdOrder.created_at || new Date().toISOString()}
              customerName={customerName.trim()}
              customerPhone={customerPhone.trim()}
              customerAddress={customerAddress.trim()}
              paymentMethod="bank_transfer"
              subtotal={createdOrder.subtotal}
              shippingCost={0}
              totalAmount={createdOrder.subtotal}
              shippingConfirmed={false}
              paymentStatus="unpaid"
              fulfillmentStatus="awaiting_payment"
              rejectionReason={null}
              notes={notes.trim() || null}
              items={submittedItems}
            />
          </div>
          {checkoutWhatsAppUrl ? (
            <p className="checkout-expiry">Kirim konfirmasi kepada admin melalui WhatsApp. Simpan tautan pelacakan pesanan dan nota ini untuk melihat pembaruan berikutnya.</p>
          ) : (
            <p className="checkout-page-error">Nomor WhatsApp admin belum tersedia. Simpan nomor pesanan dan hubungi toko melalui kontak resmi.</p>
          )}
          <div className="checkout-tracking-actions">
            <Link className="button button-secondary order-status-back-button" to={`/pesanan/lacak?nomor=${encodeURIComponent(createdOrder.order_number)}&token=${encodeURIComponent(createdOrder.customer_access_token)}`}>Lihat status pesanan</Link>
            <Link className="button button-secondary order-status-back-button" to="/pesanan-saya">Pesanan Saya</Link>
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
            <div className="checkout-operating-notice" role="note">
              <span className="checkout-operating-notice-icon" aria-hidden="true">!</span>
              <div><strong>Informasi jam operasional</strong><p>Pesanan yang tercatat di luar jam operasional akan dikonfirmasi pada saat jam operasional dibuka. Jam buka: Senin–Sabtu, {businessProfile.open_time.replace(':', '.')}–{businessProfile.close_time.replace(':', '.')} WIB. Minggu tutup.</p></div>
            </div>
            <div className="cart-items-heading">
              <div><span className="panel-kicker">PRODUK DIPILIH</span><h2>Isi keranjang ({lines.reduce((total, line) => total + line.quantity, 0)} unit)</h2></div>
              <Link className="button button-secondary" to="/katalog">+ Tambah produk lain</Link>
            </div>

            {loadingProducts ? <p className="checkout-empty">Memuat produk dalam keranjang...</p> : null}
            {loadError && <div className="checkout-page-error" role="alert">{loadError}</div>}

            <div className="customer-cart-list">
              {displayLines.map((line) => (
                <article className="customer-cart-line" key={`${line.product_id}-${line.variant_id}-${line.requested_size}`}>
                  {line.cartImageUrl ? <img className="customer-cart-line-image" src={line.cartImageUrl} alt={line.cartImageAlt} /> : <div className="customer-cart-line-image customer-cart-line-placeholder">ONONAN BATIK</div>}
                  <div className="customer-cart-line-main">
                    <h3>{line.product?.name || 'Produk tidak tersedia'}</h3>
                    <p>{line.product?.category?.name || 'Koleksi Batik'} · {line.variant?.variant_name || 'Varian tidak tersedia'}</p>
                    <p className="customer-cart-line-size">Ukuran: <strong>{line.size?.size_label || line.requested_size}</strong>{line.size && <span className={line.size.stock_quantity > 0 ? 'customer-cart-size-available' : 'customer-cart-size-unavailable'}>{line.size.stock_quantity > 0 ? ` · Stok ${line.size.stock_quantity}` : ' · Habis'}</span>}</p>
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
            <label className="checkout-field"><span>Nomor WhatsApp *</span><input type="tel" inputMode="tel" value={customerPhone} onChange={(event) => setCustomerPhone(event.target.value)} minLength={8} maxLength={25} pattern="[0-9+() -]{8,25}" autoComplete="tel" required disabled={submitting} placeholder="081234567890" /></label>
            <label className="checkout-field"><span>Alamat lengkap pengiriman *</span><textarea value={customerAddress} onChange={(event) => setCustomerAddress(event.target.value)} minLength={10} maxLength={500} autoComplete="street-address" required disabled={submitting} rows={4} placeholder="Nama jalan, nomor rumah, desa/kelurahan, kecamatan, kota/kabupaten, kode pos" /></label>
            <div className="checkout-field"><span>Metode pembayaran</span><div className="checkout-fixed-payment"><strong>Transfer bank</strong><p>Pembayaran dan total akhir akan dikonfirmasi bersama admin melalui WhatsApp setelah pesanan dicatat. Toko tidak menyediakan QRIS.</p></div></div>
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
            <div className="checkout-notice">Total sementara mencakup subtotal produk saja. Ongkos kirim disepakati melalui WhatsApp dan dimasukkan admin saat konfirmasi akhir di website.</div>
            <button className="button button-primary checkout-submit" type="submit" disabled={submitting || !cartReady}>{submitting ? 'Membuat pesanan...' : 'Buat Pesanan & Nota'}</button>
            <Link className="button button-secondary checkout-submit" to="/katalog">Kembali ke katalog</Link>
          </aside>
        </form>
      )}
    </PageLayout>
  )
}


function paymentStatusLabel(status: string) {
  const labels: Record<string, string> = {
    unpaid: 'Menunggu konfirmasi admin',
    proof_submitted: 'Menunggu konfirmasi admin',
    paid: 'Pesanan lunas · dikonfirmasi admin',
    rejected: 'Ditolak',
    refunded: 'Dana dikembalikan',
  }
  return labels[status] ?? status
}

function fulfillmentStatusLabel(status: string) {
  const labels: Record<string, string> = {
    awaiting_payment: 'Menunggu konfirmasi admin',
    processing: 'Sedang diproses',
    packed: 'Dikemas',
    shipped: 'Barang sedang diantar',
    ready_for_pickup: 'Siap diambil',
    completed: 'Selesai',
    cancelled: 'Dibatalkan',
  }
  return labels[status] ?? status
}

function OrderTrackingPage() {
  const [searchParams] = useSearchParams()
  const orderNumber = searchParams.get('nomor') ?? ''
  const accessToken = searchParams.get('token') ?? ''
  const [order, setOrder] = useState<OnlineOrderStatus | null>(null)
  const [businessProfile, setBusinessProfile] = useState(DEFAULT_PUBLIC_BUSINESS_PROFILE)
  const [loading, setLoading] = useState(true)
  const [refreshKey, setRefreshKey] = useState(0)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [cancelling, setCancelling] = useState(false)
  const [reviewStatus, setReviewStatus] = useState<CustomerOrderReviewStatus | null>(null)
  const [reviewLoading, setReviewLoading] = useState(false)
  const [reviewRating, setReviewRating] = useState(5)
  const [reviewText, setReviewText] = useState('')
  const [reviewSubmitting, setReviewSubmitting] = useState(false)
  const [reviewError, setReviewError] = useState('')
  const [reviewMessage, setReviewMessage] = useState('')

  useEffect(() => {
    let active = true
    fetchPublicBusinessProfile().then((profile) => { if (active) setBusinessProfile(profile) })
    return () => { active = false }
  }, [])

  useEffect(() => {
    let cancelled = false
    async function loadOrder() {
      setLoading(true)
      setError('')
      if (!orderNumber || !accessToken) {
        setOrder(null)
        setError('Tautan pelacakan tidak lengkap. Gunakan tautan rahasia dari halaman pesanan berhasil dibuat.')
        setLoading(false)
        return
      }
      const result = await fetchOnlineOrderStatus(orderNumber, accessToken)
      if (cancelled) return
      setOrder(result.data)
      if (result.data) rememberCustomerOrder(orderNumber, accessToken, result.data.created_at)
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

  /* eslint-disable react-hooks/set-state-in-effect -- Review loading/error state follows the selected tracking order. */
  useEffect(() => {
    let active = true
    if (!order || !orderNumber || !accessToken) {
      // Review UI is only rendered for a valid tracked order; no state reset is needed here.
      return () => { active = false }
    }

    setReviewLoading(true)
    setReviewError('')
    void fetchCustomerOrderReview({ orderNumber: order.order_number, accessToken })
      .then((result) => {
        if (!active) return
        if (result.error) {
          setReviewStatus(null)
          setReviewError('Formulir masukan belum dapat dimuat. Silakan coba muat ulang halaman atau hubungi admin.')
          return
        }
        setReviewStatus(result.data)
        setReviewRating(result.data?.rating ?? (order.rejection_reason ? 0 : 5))
        setReviewText(result.data?.review_text ?? '')
      })
      .catch((err: unknown) => {
        if (!active) return
        console.error('Gagal memuat status ulasan pelanggan:', err)
        setReviewStatus(null)
        setReviewError('Formulir masukan belum dapat dimuat. Silakan coba muat ulang halaman.')
      })
      .finally(() => { if (active) setReviewLoading(false) })

    return () => { active = false }
  }, [order, orderNumber, accessToken])
  /* eslint-enable react-hooks/set-state-in-effect */

  async function handleSubmitCustomerReview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!order || reviewSubmitting || !reviewStatus?.eligible || reviewStatus.submitted) return
    setReviewSubmitting(true)
    setReviewError('')
    setReviewMessage('')
    try {
      const result = await submitCustomerOrderReview({
        orderNumber: order.order_number,
        accessToken,
        rating: reviewRating,
        reviewText: reviewText.trim(),
      })
      if (result.error || !result.data) throw new Error(result.error || 'Ulasan belum berhasil disimpan.')
      setReviewStatus(result.data)
      setReviewRating(result.data.rating ?? reviewRating)
      setReviewText(result.data.review_text ?? '')
      setReviewMessage(order?.fulfillment_status === 'cancelled' && Boolean(order.rejection_reason) ? 'Terima kasih! Laporan Anda berhasil dikirim ke admin Ononan Batik.' : 'Terima kasih! Rating dan ulasan Anda berhasil dikirim ke Ononan Batik.')
    } catch (err) {
      console.error('Pengiriman rating gagal:', err)
      setReviewError(err instanceof Error ? err.message : order.rejection_reason ? 'Laporan belum berhasil dikirim. Silakan coba lagi.' : 'Ulasan belum berhasil dikirim. Silakan coba lagi.')
    } finally {
      setReviewSubmitting(false)
    }
  }

  const canCancel = Boolean(order && order.fulfillment_status === 'awaiting_payment' && order.payment_status !== 'paid' && !order.stock_released_at && !order.rejection_reason)
  const isRejected = Boolean(order?.fulfillment_status === 'cancelled' && order.rejection_reason)
  const isCancelled = Boolean(order?.fulfillment_status === 'cancelled' && !order.rejection_reason)
  const isConfirmed = Boolean(order?.payment_status === 'paid' && order.fulfillment_status !== 'cancelled')

  async function handleCancelOrder() {
    if (!order) return
    const confirmed = await showAppConfirm({
      title: 'Batalkan pesanan?',
      description: 'Tindakan ini tidak dapat dibatalkan. Stok yang masih direservasi akan dikembalikan.',
      details: [`Nomor pesanan: ${order.order_number}`],
      tone: 'danger',
      icon: 'alert',
      confirmLabel: 'Batalkan pesanan',
      cancelLabel: 'Jangan batalkan',
    })
    if (!confirmed) return
    setCancelling(true)
    setError('')
    setMessage('')
    try {
      const result = await cancelOnlineOrder({ orderNumber: order.order_number, accessToken })
      if (result.error) throw new Error(result.error)
      setMessage('Pesanan berhasil dibatalkan. Riwayat tetap tersimpan dan stok reservasi telah dikembalikan jika masih tersedia.')
      setRefreshKey((key) => key + 1)
    } catch (err) {
      console.error('Pembatalan pesanan gagal:', err)
      setError(err instanceof Error ? `Pesanan belum berhasil dibatalkan: ${err.message}` : 'Pesanan belum berhasil dibatalkan. Muat ulang dan coba lagi.')
    } finally {
      setCancelling(false)
    }
  }

  const whatsappMessage = order
    ? `Halo Admin Ononan Batik, saya ingin menindaklanjuti pesanan ${order.order_number}.\nNama: ${order.customer_name}\nSubtotal produk: ${formatRupiah(Number(order.subtotal))}\nMohon konfirmasi ongkos kirim dan total transfer.`
    : ''
  const whatsappUrl = order ? getWhatsAppOrderUrl(businessProfile.whatsapp_number, whatsappMessage) : ''
  const receiptItems: OrderReceiptItem[] = order ? order.items.map((item) => ({
    productName: item.product_name,
    variantName: item.variant_name,
    sku: item.sku,
    quantity: item.quantity,
    unitPrice: item.unit_price,
    lineTotal: item.line_total,
  })) : []

  return (
    <PageLayout>
      <section className="page-intro">
        <p className="eyebrow">STATUS PESANAN</p>
        <h1>Cek pesanan Anda.</h1>
        <p>Lihat nota dan status pesanan. Admin akan mengonfirmasi pesanan serta ongkos kirim melalui WhatsApp, lalu mencatat statusnya di website.</p>
      </section>

      {loading ? (
        <section className="information-panel order-panel"><OrderStatusLoading title="Memeriksa status pesanan" description="Sedang mengambil data terbaru dari server. Tampilan akan muncul setelah server merespons." /></section>
      ) : error && !order ? (
        <section className="information-panel order-panel" role="alert"><h2>Pesanan belum dapat ditampilkan.</h2><p>{error}</p><div className="checkout-tracking-actions"><button className="button button-primary" type="button" onClick={() => setRefreshKey((key) => key + 1)}>Coba lagi</button><Link className="button button-secondary" to="/katalog">Kembali ke katalog</Link></div></section>
      ) : order ? (
        <section className="information-panel order-panel checkout-created order-flow-panel">
          <OrderStatusInline
            status={isRejected ? 'rejected' : isCancelled ? 'cancelled' : isConfirmed ? 'paid' : 'pending'}
            orderNumber={order.order_number}
            description={isRejected
              ? 'Mohon maaf atas ketidaknyamanannya. Pesanan belum dapat kami proses. Silakan lihat alasan penolakan di bawah.'
              : isCancelled
                ? 'Pesanan sudah dibatalkan dan tidak lagi diproses.'
                : isConfirmed
                  ? order.fulfillment_status === 'completed'
                    ? 'Terima kasih telah berbelanja di Ononan Batik. Pesanan sudah lunas dan selesai.'
                    : order.fulfillment_status === 'shipped'
                      ? 'Terima kasih telah berbelanja di Ononan Batik. Pesanan sudah lunas dan barang sedang diantar.'
                      : 'Terima kasih telah berbelanja di Ononan Batik. Pesanan sudah dikonfirmasi admin dan berstatus lunas.'
                  : 'Admin belum mengonfirmasi pesanan. Silakan konfirmasi melalui WhatsApp dan tunggu admin menetapkan ongkos kirim serta total akhir.'}
          >
            {isConfirmed || isRejected || isCancelled ? (
              <Link className="button button-primary" to="/katalog">Beli Lagi</Link>
            ) : whatsappUrl ? (
              <a className="button button-primary" href={whatsappUrl} target="_blank" rel="noreferrer">Konfirmasi via WhatsApp</a>
            ) : null}
            <a className="button button-secondary" href="#nota-pesanan">Lihat Nota</a>
            {!isConfirmed && !isRejected && !isCancelled && canCancel ? (
              <button className="button button-danger order-status-cancel-button" type="button" disabled={cancelling} onClick={() => void handleCancelOrder()}>
                {cancelling ? 'Membatalkan...' : 'Batalkan Pesanan'}
              </button>
            ) : null}
          </OrderStatusInline>

          {cancelling && <OrderStatusLoading compact title="Membatalkan pesanan" description="Sedang memperbarui status dan mengembalikan stok reservasi." />}
          {message && <div className="checkout-notice success" role="status">{message}</div>}
          {error && <div className="checkout-page-error" role="alert">{error}</div>}
          {isRejected && order.rejection_reason && (
            <div className="order-receipt-rejection"><strong>Alasan penolakan dari admin</strong><p>{order.rejection_reason}</p></div>
          )}

          <div id="nota-pesanan" className="order-receipt-section">
            <OnlineOrderReceipt
              orderNumber={order.order_number}
              createdAt={order.created_at}
              customerName={order.customer_name}
              customerPhone={order.customer_phone}
              customerAddress={order.customer_address}
              paymentMethod={order.payment_method}
              subtotal={order.subtotal}
              shippingCost={order.shipping_cost}
              totalAmount={order.total_amount}
              shippingConfirmed={Boolean(order.shipping_confirmed_at)}
              paymentStatus={order.payment_status}
              fulfillmentStatus={order.fulfillment_status}
              rejectionReason={order.rejection_reason}
              notes={order.notes}
              items={receiptItems}
            />
          </div>

          {reviewLoading && (isConfirmed || isRejected) && (
            <section className="customer-review-panel"><OrderStatusLoading compact title="Memeriksa formulir masukan" description="Menghubungkan ke server..." /></section>
          )}
          {reviewError && (isConfirmed || isRejected) && (
            <div className="checkout-page-error" role="alert">{reviewError}</div>
          )}
          {reviewMessage && <div className="checkout-notice success" role="status">{reviewMessage}</div>}
          {reviewStatus?.submitted && (
            <section className="customer-review-panel customer-review-submitted" aria-label="Ulasan Anda">
              <p className="panel-kicker">{isRejected ? 'LAPORAN ANDA' : 'ULASAN ANDA'}</p>
              <h2>{isRejected ? 'Terima kasih, laporan Anda sudah diterima.' : 'Terima kasih atas penilaian Anda.'}</h2>
              <div className="customer-review-stars customer-review-stars-static" aria-label={`Rating ${reviewStatus.rating ?? 0} dari 5 bintang`}>
                {Array.from({ length: 5 }, (_, index) => <span key={index} className={index < (reviewStatus.rating ?? 0) ? 'active' : ''}>★</span>)}
                <strong>{reviewStatus.rating}/5</strong>
              </div>
              {reviewStatus.review_text ? <p className="customer-review-submitted-text">“{reviewStatus.review_text}”</p> : <p className="customer-review-submitted-text">Anda memberi rating tanpa komentar tertulis.</p>}
              {reviewStatus.created_at && <p className="customer-review-date">Dikirim {new Date(reviewStatus.created_at).toLocaleString('id-ID')}</p>}
            </section>
          )}
          {reviewStatus?.eligible && !reviewStatus.submitted && (
            <section className="customer-review-panel" aria-label={isRejected ? 'Kirim laporan kepada admin' : 'Beri rating dan ulasan'}>
              <p className="panel-kicker">{isRejected ? 'MASUKAN PELANGGAN' : 'BAGIKAN PENGALAMAN'}</p>
              <h2>{isRejected ? 'Kirim laporan (opsional)' : 'Bagaimana pengalaman Anda?'}</h2>
              <p className="customer-review-description">{isRejected ? 'Kolom laporan bersifat opsional. Pilih penilaian agar masukan dapat dikirim dan diteruskan ke admin melalui menu Notifikasi & Ulasan Pelanggan.' : 'Rating dan ulasan ini opsional. Masukan Anda membantu Ononan Batik meningkatkan layanan.'}</p>
              <form onSubmit={(event) => void handleSubmitCustomerReview(event)}>
                {reviewSubmitting && <OrderStatusLoading compact title={isRejected ? 'Mengirim laporan' : 'Mengirim ulasan'} description="Sedang menyimpan masukan ke server. Mohon tunggu responsnya." />}
                <label className="customer-review-label">{isRejected ? 'Penilaian (wajib untuk mengirim laporan)' : 'Rating Anda'}</label>
                <div className="customer-review-stars" role="radiogroup" aria-label="Pilih rating dari 1 sampai 5 bintang">
                  {Array.from({ length: 5 }, (_, index) => {
                    const value = index + 1
                    return (
                      <button
                        key={value}
                        type="button"
                        role="radio"
                        aria-checked={reviewRating === value}
                        aria-label={`${value} bintang`}
                        className={value <= reviewRating ? 'active' : ''}
                        onClick={() => setReviewRating(value)}
                        disabled={reviewSubmitting}
                      >★</button>
                    )
                  })}
                  <span>{reviewRating} dari 5</span>
                </div>
                <label className="customer-review-label" htmlFor="customer-order-review-text">{isRejected ? 'Laporan / masukan (opsional)' : 'Ulasan (opsional)'}</label>
                <textarea
                  id="customer-order-review-text"
                  value={reviewText}
                  onChange={(event) => setReviewText(event.target.value)}
                  maxLength={1200}
                  rows={4}
                  placeholder={isRejected ? 'Ceritakan kendala atau alasan yang ingin disampaikan kepada admin...' : 'Ceritakan pengalaman Anda berbelanja di Ononan Batik...'}
                  disabled={reviewSubmitting}
                />
                <div className="customer-review-form-footer">
                  <span>{reviewText.length}/1200 karakter</span>
                  <button className="button button-primary" type="submit" disabled={reviewSubmitting}>
                    {reviewSubmitting ? (isRejected ? 'Mengirim laporan...' : 'Mengirim ulasan...') : (isRejected ? 'Kirim laporan ke admin' : 'Kirim rating & ulasan')}
                  </button>
                </div>
              </form>
            </section>
          )}
          <div className="checkout-tracking-actions order-status-refresh-actions">
            <button className="button button-secondary order-status-back-button" type="button" onClick={() => setRefreshKey((key) => key + 1)} disabled={loading}>Muat ulang status</button>
          </div>
          <p className="checkout-expiry">Status pesanan selalu diambil dari server saat halaman dibuka atau dimuat ulang. Tautan pelacakan bersifat rahasia karena memberi akses ke data pesanan.</p>
        </section>
      ) : null}
    </PageLayout>
  )
}

function CustomerOrderHistoryPage() {
  const [savedOrders, setSavedOrders] = useState<SavedCustomerOrder[]>(() => readSavedCustomerOrders())
  const [statuses, setStatuses] = useState<Record<string, { order: OnlineOrderStatus | null; error: string | null }>>({})
  const [loading, setLoading] = useState(true)
  const [refreshKey, setRefreshKey] = useState(0)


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
          Daftar ini hanya tersimpan pada browser/perangkat ini. Jangan gunakan perangkat umum, karena tautan tersimpan memberi akses ke status dan nota pesanan tersebut. Untuk riwayat lintas perangkat, sistem akun pelanggan perlu ditambahkan.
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
                    <span className={`customer-history-status ${order?.payment_status === 'paid' ? 'paid' : order?.rejection_reason || order?.fulfillment_status === 'cancelled' ? 'rejected' : ''}`}>
                      {order?.rejection_reason ? 'Pesanan ditolak' : order?.fulfillment_status === 'cancelled' ? 'Dibatalkan' : order ? paymentStatusLabel(order.payment_status) : status?.error ? 'Status belum dimuat' : loading ? 'Memuat status...' : 'Status tidak tersedia'}
                    </span>
                  </div>

                  {order ? (
                    <>
                      <div className="checkout-status-row"><span>Proses pesanan</span><strong>{fulfillmentStatusLabel(order.fulfillment_status)}</strong></div>
                      <div className="checkout-status-row"><span>Subtotal produk</span><strong>{formatRupiah(Number(order.subtotal))}</strong></div>
                      <div className="checkout-status-row"><span>Ongkos kirim</span><strong>{order.shipping_confirmed_at ? formatRupiah(Number(order.shipping_cost)) : 'Belum dikonfirmasi'}</strong></div>
                    </>
                  ) : loading && !status ? (
                    <OrderStatusLoading compact title="Memuat status pesanan" description="Mengambil status terbaru dari server." />
                  ) : (
                    <p className="customer-history-muted">{status?.error || 'Buka detail pesanan untuk mencoba kembali.'}</p>
                  )}

                  <div className="customer-history-actions">
                    <Link className="button button-primary" to={trackUrl}>Lihat nota & status</Link>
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


function CustomerOrderStatusNotificationHost() {
  const [notifications, setNotifications] = useState<OrderStatusToastItem[]>([])
  const location = useLocation()

  const dismissNotification = useCallback((id: string) => {
    setNotifications((current) => current.filter((item) => item.id !== id))
  }, [])

  useEffect(() => {
    let active = true
    let checking = false

    async function checkForOrderUpdates() {
      if (checking || document.visibilityState === 'hidden' || location.pathname.startsWith('/admin')) return
      checking = true
      try {
        const savedOrders = readSavedCustomerOrders()
        if (savedOrders.length === 0) return

        const snapshots = readCustomerOrderStatusSnapshots()
        const ordersToCheck = savedOrders.filter((saved) => {
          const previous = snapshots[saved.order_number]
          return !previous || previous === 'pending'
        })
        if (ordersToCheck.length === 0) return

        const results = await Promise.all(ordersToCheck.map(async (saved) => {
          try {
            const result = await fetchOnlineOrderStatus(saved.order_number, saved.customer_access_token)
            return { saved, order: result.data }
          } catch (error) {
            console.warn('Pembaruan notifikasi pesanan belum dapat diperiksa:', error)
            return { saved, order: null }
          }
        }))

        if (!active) return

        const nextSnapshots = { ...snapshots }
        const newNotifications: OrderStatusToastItem[] = []

        for (const result of results) {
          if (!result.order) continue
          const current = getCustomerOrderStatusSnapshot(result.order)
          const previous = snapshots[result.saved.order_number]

          if (current !== 'pending' && current !== previous) {
            newNotifications.push({
              id: `${result.saved.order_number}:${current}`,
              orderNumber: result.saved.order_number,
              status: current,
            })
          }
          nextSnapshots[result.saved.order_number] = current
        }

        writeCustomerOrderStatusSnapshots(nextSnapshots)
        if (newNotifications.length > 0) {
          setNotifications((current) => {
            const combined = [...current, ...newNotifications]
            return combined.filter((item, index) => combined.findIndex((candidate) => candidate.id === item.id) === index).slice(-3)
          })
        }
      } finally {
        checking = false
      }
    }

    const handleFocus = () => { void checkForOrderUpdates() }
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') void checkForOrderUpdates()
    }

    void checkForOrderUpdates()
    window.addEventListener('focus', handleFocus)
    window.addEventListener('ononan:customer-orders-updated', handleFocus)
    document.addEventListener('visibilitychange', handleVisibilityChange)

    return () => {
      active = false
      window.removeEventListener('focus', handleFocus)
      window.removeEventListener('ononan:customer-orders-updated', handleFocus)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
    }
  }, [location.pathname])

  return (
    <div className="order-update-toast-stack" aria-label="Notifikasi pembaruan pesanan">
      {notifications.map((notification) => (
        <OrderStatusNotification key={notification.id} notification={notification} onDismiss={dismissNotification} />
      ))}
    </div>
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
      <Route path="/admin/storage" element={<AdminStoragePage />} />
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <GlobalLoadingOverlay />
      <CustomerOrderStatusNotificationHost />
      <AppRoutes />
    </BrowserRouter>
  )
}
