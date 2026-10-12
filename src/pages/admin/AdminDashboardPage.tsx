
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../../lib/supabaseClient'
import './Admin.css'

type DashboardSummary = {
  todaySales: number
  pendingOrders: number
  criticalVariants: number
  bestSeller: string
}

const initialSummary: DashboardSummary = {
  todaySales: 0,
  pendingOrders: 0,
  criticalVariants: 0,
  bestSeller: 'Belum ada data',
}

function formatRupiah(value: number) {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(value)
}

export default function AdminDashboardPage() {
  const navigate = useNavigate()
  const [checking, setChecking] = useState(true)
  const [displayName, setDisplayName] = useState('Admin')
  const [role, setRole] = useState('')
  const [summary, setSummary] =
    useState<DashboardSummary>(initialSummary)
  const [dataError, setDataError] = useState('')

  useEffect(() => {
    let active = true

    async function loadDashboard() {
      try {
        const {
          data: { session },
          error: sessionError,
        } = await supabase.auth.getSession()

        if (!active) return

        if (sessionError || !session) {
          navigate('/admin/login', { replace: true })
          return
        }

        const { data: profile, error: profileError } = await supabase
          .from('admin_profiles')
          .select('display_name, role, is_active')
          .eq('user_id', session.user.id)
          .maybeSingle()

        if (!active) return

        if (
          profileError ||
          !profile ||
          !profile.is_active ||
          !['owner', 'admin'].includes(profile.role)
        ) {
          await supabase.auth.signOut()
          if (active) navigate('/admin/login', { replace: true })
          return
        }

        setDisplayName(profile.display_name)
        setRole(profile.role)

        const now = new Date()
        const startOfDay = new Date(now)
        startOfDay.setHours(0, 0, 0, 0)

        const startOfTomorrow = new Date(startOfDay)
        startOfTomorrow.setDate(startOfTomorrow.getDate() + 1)

        const [
          salesResult,
          pendingResult,
          variantResult,
          paidOrdersResult,
        ] = await Promise.all([
          supabase
            .from('orders')
            .select('total_amount')
            .eq('payment_status', 'paid')
            .gte('created_at', startOfDay.toISOString())
            .lt('created_at', startOfTomorrow.toISOString()),

          supabase
            .from('orders')
            .select('id')
            .in('payment_status', ['unpaid', 'proof_submitted']),

          supabase
            .from('product_variants')
            .select('stock_quantity, low_stock_threshold')
            .eq('is_active', true),

          supabase
            .from('orders')
            .select('id')
            .eq('payment_status', 'paid')
            .neq('fulfillment_status', 'cancelled'),
        ])

        if (!active) return

        const queryErrors = [
          salesResult.error,
          pendingResult.error,
          variantResult.error,
          paidOrdersResult.error,
        ].filter(Boolean)

        let bestSeller = 'Belum ada data'

        if (paidOrdersResult.data && paidOrdersResult.data.length > 0) {
          const paidOrderIds = paidOrdersResult.data.map(
            (order) => order.id,
          )

          const { data: orderItems, error: itemsError } = await supabase
            .from('order_items')
            .select('product_name_snapshot, quantity')
            .in('order_id', paidOrderIds)

          if (itemsError) {
            queryErrors.push(itemsError)
          } else if (orderItems && orderItems.length > 0) {
            const totals = new Map<string, number>()

            for (const item of orderItems) {
              const name = item.product_name_snapshot
              const quantity = Number(item.quantity) || 0
              totals.set(name, (totals.get(name) ?? 0) + quantity)
            }

            const ranked = [...totals.entries()].sort(
              (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
            )

            if (ranked.length > 0) {
              bestSeller = ranked[0][0]
            }
          }
        }

        if (queryErrors.length > 0) {
          console.error('Sebagian ringkasan dashboard gagal dimuat:', queryErrors)
          setDataError(
            'Sebagian ringkasan belum dapat dimuat. Periksa akses database.',
          )
        } else {
          setDataError('')
        }

        const todaySales = (salesResult.data ?? []).reduce(
          (total, order) => total + (Number(order.total_amount) || 0),
          0,
        )

        const criticalVariants = (variantResult.data ?? []).filter(
          (variant) =>
            Number(variant.stock_quantity) <=
            Number(variant.low_stock_threshold),
        ).length

        setSummary({
          todaySales,
          pendingOrders: pendingResult.data?.length ?? 0,
          criticalVariants,
          bestSeller,
        })
      } catch (error) {
        console.error('Gagal memuat dashboard:', error)

        if (active) {
          setDataError('Dashboard gagal memuat data. Silakan muat ulang.')
        }
      } finally {
        if (active) setChecking(false)
      }
    }

    void loadDashboard()

    return () => {
      active = false
    }
  }, [navigate])

  async function handleLogout() {
    const { error } = await supabase.auth.signOut()

    if (error) {
      window.alert('Gagal keluar. Silakan coba kembali.')
      return
    }

    navigate('/admin/login', { replace: true })
  }

  if (checking) {
    return (
      <main className="admin-loading">
        <p>Memeriksa akses admin...</p>
      </main>
    )
  }

  const menuItems = [
    'Dashboard',
    'Pesanan & Transaksi',
    'Produk & Stok',
    'Laporan Penjualan',
    'Pengaturan Toko',
  ]

  const statItems = [
    ['Omzet Hari Ini', formatRupiah(summary.todaySales)],
    ['Pesanan Perlu Diperiksa', String(summary.pendingOrders)],
    ['Varian Stok Kritis', String(summary.criticalVariants)],
    ['Produk Terlaris', summary.bestSeller],
  ]

  return (
    <main className="admin-shell">
      <aside className="admin-sidebar">
        <a href="/admin/dashboard" className="admin-sidebar-brand">
          <span className="admin-logo-placeholder">LOGO</span>
          <span>
            ONONAN
            <strong>BATIK</strong>
          </span>
        </a>

        <p className="admin-sidebar-caption">MENU UTAMA</p>

        <nav className="admin-sidebar-nav" aria-label="Navigasi admin">
          {menuItems.map((item, index) => (
            
<button
  key={item}
  type="button"
  className={`admin-nav-item ${index === 0 ? 'active' : ''}`}
  disabled={index !== 0 && index !== 2}
  onClick={() => {
    if (index === 0) navigate('/admin/dashboard')
    if (index === 2) navigate('/admin/products')
  }}
  title={
    index === 0
      ? 'Dashboard'
      : index === 2
        ? 'Kelola produk dan stok'
        : 'Modul ini akan dibuat pada tahap berikutnya'
  }
>
  <span>{['▦', '▤', '◇', '▥', '⚙'][index]}</span>
  {item}
  {index !== 0 && index !== 2 && (
    <small className="admin-nav-soon">Nanti</small>
  )}
</button>

          ))}
        </nav>

        <button
          className="admin-logout-button"
          type="button"
          onClick={handleLogout}
        >
          ↪ Keluar
        </button>
      </aside>

      <section className="admin-main">
        <header className="admin-topbar">
          <div>
            <p className="admin-eyebrow">ADMINISTRASI TOKO</p>
            <h1>Dashboard</h1>
          </div>

          <div className="admin-user">
            <div className="admin-user-avatar">
              {displayName.charAt(0).toUpperCase()}
            </div>
            <div>
              <strong>{displayName}</strong>
              <span>{role === 'owner' ? 'Pemilik Toko' : 'Admin'}</span>
            </div>
          </div>
        </header>

        <section className="admin-welcome">
          <p className="admin-eyebrow">ONONAN BATIK</p>
          <h2>Selamat datang, {displayName}.</h2>
          <p>
            Pantau penjualan, pesanan, dan kondisi stok toko melalui satu
            dashboard.
          </p>
        </section>

        {dataError && (
          <div className="admin-data-warning" role="alert">
            {dataError}
          </div>
        )}

        <section className="admin-stat-grid">
          {statItems.map(([label, value]) => (
            <article className="admin-stat-card" key={label}>
              <span>{label}</span>
              <strong>{value}</strong>
              <p>Data dari Supabase</p>
            </article>
          ))}
        </section>

        <section className="admin-next-panel">
          <p className="admin-eyebrow">RINGKASAN TOKO</p>
          <h2>Data operasional Ononan Batik</h2>
          <p>
            Omzet menghitung transaksi berstatus lunas yang dibuat hari ini.
            Pesanan perlu diperiksa mencakup pembayaran yang belum lunas atau
            bukti yang menunggu verifikasi. Stok kritis menghitung varian
            aktif yang stoknya sama dengan atau di bawah batas minimum.
          </p>
          <p>
            Angka akan bertambah ketika transaksi dan data produk yang valid
            sudah dimasukkan. Belum ada transaksi palsu yang ditambahkan.
          </p>
        </section>

        <p className="admin-dashboard-footnote">
          Ringkasan awal · Gunakan menu transaksi untuk memeriksa detail
          setelah modul transaksi tersedia.
        </p>
      </section>
    </main>
  )
}
