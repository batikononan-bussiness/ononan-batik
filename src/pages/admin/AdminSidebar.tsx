import { Link, useNavigate } from 'react-router-dom'
import './AdminSidebar.css'

export type AdminNavItem = 'dashboard' | 'reports' | 'online' | 'offline' | 'products'

type Props = {
  activeItem: AdminNavItem
  onLogout: () => void | Promise<void>
}

type MenuIconName = 'dashboard' | 'chart' | 'cart' | 'receipt' | 'package'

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
  }
}

export default function AdminSidebar({ activeItem, onLogout }: Props) {
  const navigate = useNavigate()

  return (
    <aside className="admin-sidebar">
      <Link to="/admin/dashboard" className="admin-sidebar-brand">
        <span className="admin-logo-placeholder">LOGO</span>
        <span>
          ONONAN
          <strong>BATIK</strong>
        </span>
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

      <button className="admin-logout-button" type="button" onClick={() => void onLogout()}>
        <span className="admin-nav-icon" aria-hidden="true">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M10 17l5-5-5-5M15 12H3" />
            <path d="M12 3h7a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-7" />
          </svg>
        </span>
        Keluar
      </button>
    </aside>
  )
}
