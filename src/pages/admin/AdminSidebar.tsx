import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import './AdminSidebar.css'

export type AdminNavItem = 'dashboard' | 'reports' | 'online' | 'offline' | 'products' | 'storage' | 'settings'

type Props = {
  activeItem: AdminNavItem
  onLogout: () => void | Promise<void>
}

type MenuIconName = 'dashboard' | 'chart' | 'cart' | 'receipt' | 'package' | 'hard-drive' | 'settings' | 'more'

type MenuItem = {
  key: AdminNavItem
  label: string
  path: string
  icon: MenuIconName
}

type MenuGroup = {
  label: string
  items: MenuItem[]
}

const menuGroups: MenuGroup[] = [
  {
    label: 'Penjualan',
    items: [
      { key: 'dashboard', label: 'Dashboard', path: '/admin/dashboard', icon: 'dashboard' },
      { key: 'reports', label: 'Laporan', path: '/admin/reports', icon: 'chart' },
    ],
  },
  {
    label: 'Transaksi',
    items: [
      { key: 'online', label: 'Transaksi Online', path: '/admin/online-orders', icon: 'cart' },
      { key: 'offline', label: 'Transaksi Offline', path: '/admin/transactions', icon: 'receipt' },
    ],
  },
  {
    label: 'Manajemen Produk',
    items: [
      { key: 'products', label: 'Produk & Stok', path: '/admin/products', icon: 'package' },
    ],
  },
  {
    label: 'Sistem',
    items: [
      { key: 'storage', label: 'Penyimpanan', path: '/admin/storage', icon: 'hard-drive' },
    ],
  },
]

function MenuIcon({ name }: { name: MenuIconName }) {
  const shared = {
    width: 18,
    height: 18,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.8,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    focusable: false,
    'aria-hidden': true as const,
  }

  switch (name) {
    case 'dashboard':
      return (
        <svg {...shared}>
          <rect x="3" y="3" width="7" height="7" rx="1" />
          <rect x="14" y="3" width="7" height="7" rx="1" />
          <rect x="3" y="14" width="7" height="7" rx="1" />
          <rect x="14" y="14" width="7" height="7" rx="1" />
        </svg>
      )
    case 'chart':
      return (
        <svg {...shared}>
          <path d="M3 3v18h18" />
          <path d="M8 16v-5M13 16V6M18 16V9" />
        </svg>
      )
    case 'cart':
      return (
        <svg {...shared}>
          <circle cx="9" cy="21" r="1" />
          <circle cx="19" cy="21" r="1" />
          <path d="M1.5 2.5h3l2.7 12.3a2 2 0 0 0 2 1.6h9.6a2 2 0 0 0 2-1.6L22.5 7H5.4" />
        </svg>
      )
    case 'receipt':
      return (
        <svg {...shared}>
          <path d="M5 2.5h14v19l-3.5-2-3.5 2-3.5-2L5 21.5z" />
          <path d="M8 7h8M8 11h8M8 15h5" />
        </svg>
      )
    case 'package':
      return (
        <svg {...shared}>
          <path d="m12 3 9 5v8l-9 5-9-5V8z" />
          <path d="m3.5 8.2 8.5 4.9 8.5-4.9M12 13.1V21M8 5.2l9 5" />
        </svg>
      )
    case 'hard-drive':
      return (
        <svg {...shared}>
          <rect x="3" y="4" width="18" height="15" rx="2" />
          <path d="M7 15h.01M11 15h.01M15 15h.01M3 9h18" />
        </svg>
      )
    case 'settings':
      return (
        <svg {...shared}>
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.7 1.7 0 0 0 .34 1.88l.06.06-1.7 2.94-.08-.03a1.7 1.7 0 0 0-1.78.55l-.05.07h-3.4l-.02-.08a1.7 1.7 0 0 0-1.35-1.16 1.7 1.7 0 0 0-1.52.62l-.05.06-2.94-1.7.02-.08a1.7 1.7 0 0 0-.55-1.78l-.07-.05v-3.4l.08-.02a1.7 1.7 0 0 0 1.16-1.35 1.7 1.7 0 0 0-.62-1.52l-.06-.05 1.7-2.94.08.02a1.7 1.7 0 0 0 1.78-.55l.05-.07h3.4l.02.08a1.7 1.7 0 0 0 1.35 1.16 1.7 1.7 0 0 0 1.52-.62l.05-.06 2.94 1.7-.02.08a1.7 1.7 0 0 0 .55 1.78l.07.05v3.4l-.08.02a1.7 1.7 0 0 0-1.16 1.35Z" transform="translate(-1 -1) scale(1.08)" />
        </svg>
      )
    case 'more':
      return (
        <svg {...shared}>
          <circle cx="5" cy="12" r="1.4" />
          <circle cx="12" cy="12" r="1.4" />
          <circle cx="19" cy="12" r="1.4" />
        </svg>
      )
  }
}

export default function AdminSidebar({ activeItem, onLogout }: Props) {
  const navigate = useNavigate()
  const [moreOpen, setMoreOpen] = useState(false)
  const moreIsActive = activeItem === 'products' || activeItem === 'storage' || activeItem === 'settings'

  const goTo = (path: string) => {
    setMoreOpen(false)
    navigate(path)
  }

  return (
    <aside className="admin-sidebar">
      <Link to="/admin/dashboard" className="admin-sidebar-brand">
        <img
          className="admin-sidebar-logo-image"
          src="/images/ononan-batik-logo.png"
          alt="Logo Ononan Batik"
        />
      </Link>

      <nav className="admin-sidebar-nav admin-sidebar-nav-grouped" aria-label="Navigasi admin">
        {menuGroups.map((group) => (
          <section className="admin-sidebar-group" key={group.label}>
            <p className="admin-sidebar-caption">{group.label}</p>
            <div className="admin-sidebar-group-items">
              {group.items.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  className={`admin-nav-item ${activeItem === item.key ? 'active' : ''}`}
                  aria-current={activeItem === item.key ? 'page' : undefined}
                  onClick={() => navigate(item.path)}
                >
                  <span className="admin-nav-icon"><MenuIcon name={item.icon} /></span>
                  <span className="admin-nav-label">{item.label}</span>
                </button>
              ))}
            </div>
          </section>
        ))}
      </nav>

      <div className="admin-sidebar-bottom">
        <button
          type="button"
          className={`admin-nav-item admin-settings-nav-item ${activeItem === 'settings' ? 'active' : ''}`}
          aria-current={activeItem === 'settings' ? 'page' : undefined}
          onClick={() => navigate('/admin/settings')}
        >
          <span className="admin-nav-icon"><MenuIcon name="settings" /></span>
          <span className="admin-nav-label">Pengaturan</span>
        </button>
        <button className="admin-logout-button" type="button" onClick={() => void onLogout()}>
          <span className="admin-nav-icon" aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M10 17l5-5-5-5M15 12H3" />
              <path d="M12 3h7a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-7" />
            </svg>
          </span>
          Keluar
        </button>
      </div>

      <nav className="admin-mobile-tabbar" aria-label="Navigasi admin mobile">
        <button type="button" className={`admin-mobile-tab${activeItem === 'dashboard' ? ' active' : ''}`} aria-current={activeItem === 'dashboard' ? 'page' : undefined} onClick={() => goTo('/admin/dashboard')}>
          <MenuIcon name="dashboard" /><span>Dashboard</span>
        </button>
        <button type="button" className={`admin-mobile-tab${activeItem === 'reports' ? ' active' : ''}`} aria-current={activeItem === 'reports' ? 'page' : undefined} onClick={() => goTo('/admin/reports')}>
          <MenuIcon name="chart" /><span>Laporan</span>
        </button>
        <button type="button" className={`admin-mobile-tab${activeItem === 'online' ? ' active' : ''}`} aria-current={activeItem === 'online' ? 'page' : undefined} onClick={() => goTo('/admin/online-orders')}>
          <MenuIcon name="cart" /><span>Online</span>
        </button>
        <button type="button" className={`admin-mobile-tab${activeItem === 'offline' ? ' active' : ''}`} aria-current={activeItem === 'offline' ? 'page' : undefined} onClick={() => goTo('/admin/transactions')}>
          <MenuIcon name="receipt" /><span>Offline</span>
        </button>
        <div className="admin-mobile-more-wrap">
          <button
            type="button"
            className={`admin-mobile-tab${moreIsActive || moreOpen ? ' active' : ''}`}
            aria-expanded={moreOpen}
            aria-haspopup="menu"
            onClick={() => setMoreOpen((current) => !current)}
          >
            <MenuIcon name="more" /><span>Lainnya</span>
          </button>
          {moreOpen && (
            <div className="admin-mobile-more-menu" role="menu">
              <button type="button" role="menuitem" className={activeItem === 'products' ? 'active' : ''} onClick={() => goTo('/admin/products')}>
                <MenuIcon name="package" /><span>Produk &amp; Stok</span>
              </button>
              <button type="button" role="menuitem" className={activeItem === 'storage' ? 'active' : ''} onClick={() => goTo('/admin/storage')}>
                <MenuIcon name="hard-drive" /><span>Penyimpanan</span>
              </button>
              <button type="button" role="menuitem" className={activeItem === 'settings' ? 'active' : ''} onClick={() => goTo('/admin/settings')}>
                <MenuIcon name="settings" /><span>Pengaturan</span>
              </button>
              <button type="button" role="menuitem" onClick={() => { setMoreOpen(false); void onLogout() }}>
                <span className="admin-more-logout-icon" aria-hidden="true">↪</span><span>Keluar</span>
              </button>
            </div>
          )}
        </div>
      </nav>
    </aside>
  )
}
