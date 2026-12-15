
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../../lib/supabaseClient'
import './Admin.css'
import './AdminDashboardTrends.css'
import './AdminExpandDetail.css'
import AdminSidebar from './AdminSidebar'
import { showAppConfirm } from '../../lib/showAppConfirm'

type DashboardSummary = {
  todaySales: number
  yesterdaySales: number
  todayProductSales: number
  yesterdayProductSales: number
  todayShippingSales: number
  yesterdayShippingSales: number
  pendingOrders: number
  pendingCreatedToday: number
  pendingCreatedYesterday: number
  criticalVariants: number
  criticalVariantsAtStartOfDay: number | null
  bestSeller: string
}

const initialSummary: DashboardSummary = {
  todaySales: 0,
  yesterdaySales: 0,
  todayProductSales: 0,
  yesterdayProductSales: 0,
  todayShippingSales: 0,
  yesterdayShippingSales: 0,
  pendingOrders: 0,
  pendingCreatedToday: 0,
  pendingCreatedYesterday: 0,
  criticalVariants: 0,
  criticalVariantsAtStartOfDay: null,
  bestSeller: 'Belum ada data',
}

type StorageCapacityAlert = { databasePercent: number; storagePercent: number; tone: 'attention' | 'warning' | 'critical' }

type TrendTone = 'positive' | 'negative' | 'neutral'
type TrendInfo = { symbol: string; text: string; tone: TrendTone }

function getTrendInfo(
  current: number,
  previous: number | null,
  higherIsBetter: boolean,
): TrendInfo {
  if (previous === null || !Number.isFinite(previous)) {
    return { symbol: '•', text: 'Pembanding belum tersedia', tone: 'neutral' }
  }

  if (current === previous) {
    return { symbol: '→', text: 'Tetap · 0%', tone: 'neutral' }
  }

  const wentUp = current > previous
  const tone: TrendTone = wentUp === higherIsBetter ? 'positive' : 'negative'

  if (previous === 0) {
    return {
      symbol: wentUp ? '↑' : '↓',
      text: wentUp ? 'Baru ada aktivitas' : 'Turun',
      tone,
    }
  }

  const percentage = Math.abs(((current - previous) / Math.abs(previous)) * 100)
  const formattedPercentage = new Intl.NumberFormat('id-ID', {
    maximumFractionDigits: 1,
    minimumFractionDigits: 0,
  }).format(percentage)

  return {
    symbol: wentUp ? '↑' : '↓',
    text: `${wentUp ? 'Naik' : 'Turun'} ${formattedPercentage}%`,
    tone,
  }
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
  const [summaryLoading, setSummaryLoading] = useState(true)
  const [displayName, setDisplayName] = useState('Admin')
  const [summary, setSummary] =
    useState<DashboardSummary>(initialSummary)
  const [dataError, setDataError] = useState('')
  const [storageCapacityAlert, setStorageCapacityAlert] = useState<StorageCapacityAlert | null>(null)
  const [expandedStatLabel, setExpandedStatLabel] = useState<string | null>(null)
  const [showOperationalDetail, setShowOperationalDetail] = useState(false)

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

        const now = new Date()
        const startOfDay = new Date(now)
        startOfDay.setHours(0, 0, 0, 0)

        const startOfYesterday = new Date(startOfDay)
        startOfYesterday.setDate(startOfYesterday.getDate() - 1)

        const startOfTomorrow = new Date(startOfDay)
        startOfTomorrow.setDate(startOfTomorrow.getDate() + 1)

        const pendingStatuses = ['unpaid', 'proof_submitted', 'rejected']
        const [
          salesResult,
          yesterdaySalesResult,
          pendingResult,
          pendingTodayResult,
          pendingYesterdayResult,
          variantResult,
          sizeResult,
          paidOrdersResult,
          storageUsageResult,
        ] = await Promise.all([
          supabase
            .from('orders')
            .select('subtotal, shipping_cost, total_amount, sales_recognized_at')
            .eq('payment_status', 'paid')
            .neq('fulfillment_status', 'cancelled')
            .eq('exclude_from_reports', false)
            .gte('sales_recognized_at', startOfDay.toISOString())
            .lt('sales_recognized_at', startOfTomorrow.toISOString()),

          supabase
            .from('orders')
            .select('subtotal, shipping_cost, total_amount, sales_recognized_at')
            .eq('payment_status', 'paid')
            .neq('fulfillment_status', 'cancelled')
            .eq('exclude_from_reports', false)
            .gte('sales_recognized_at', startOfYesterday.toISOString())
            .lt('sales_recognized_at', startOfDay.toISOString()),

          supabase
            .from('orders')
            .select('id')
            .in('payment_status', pendingStatuses)
            .neq('fulfillment_status', 'cancelled'),

          supabase
            .from('orders')
            .select('id')
            .in('payment_status', pendingStatuses)
            .neq('fulfillment_status', 'cancelled')
            .gte('created_at', startOfDay.toISOString())
            .lt('created_at', startOfTomorrow.toISOString()),

          supabase
            .from('orders')
            .select('id')
            .in('payment_status', pendingStatuses)
            .neq('fulfillment_status', 'cancelled')
            .gte('created_at', startOfYesterday.toISOString())
            .lt('created_at', startOfDay.toISOString()),

          supabase
            .from('product_variants')
            .select('id, stock_quantity, low_stock_threshold, created_at')
            .eq('is_active', true),

          supabase
            .from('product_variant_sizes')
            .select('variant_id, stock_quantity, is_active'),

          supabase
            .from('orders')
            .select('id')
            .eq('payment_status', 'paid')
            .neq('fulfillment_status', 'cancelled')
            .eq('exclude_from_reports', false),

          // Optional storage metrics: dashboard summary must still work before migration 04 is installed.
          supabase.rpc('admin_get_storage_usage'),
        ])

        if (!active) return

        if (!storageUsageResult.error && storageUsageResult.data && typeof storageUsageResult.data === 'object') {
          const storageMetrics = storageUsageResult.data as { database_bytes?: unknown; storage_bytes?: unknown }
          const dbPercent = Math.max(0, Number(storageMetrics.database_bytes) || 0) / 500_000_000 * 100
          const storagePercent = Math.max(0, Number(storageMetrics.storage_bytes) || 0) / 1_000_000_000 * 100
          const maxPercent = Math.max(dbPercent, storagePercent)
          if (maxPercent >= 70) {
            setStorageCapacityAlert({
              databasePercent: dbPercent,
              storagePercent,
              tone: maxPercent >= 95 ? 'critical' : maxPercent >= 85 ? 'warning' : 'attention',
            })
          } else {
            setStorageCapacityAlert(null)
          }
        } else {
          setStorageCapacityAlert(null)
        }

        const queryErrors: unknown[] = [
          salesResult.error,
          yesterdaySalesResult.error,
          pendingResult.error,
          pendingTodayResult.error,
          pendingYesterdayResult.error,
          variantResult.error,
          sizeResult.error,
          paidOrdersResult.error,
        ].filter(Boolean)

        // Perkirakan jumlah varian stok kritis pada awal hari dari stok
        // sekarang dan ledger pergerakan stok yang tercatat sejak tengah malam.
        let criticalVariantsAtStartOfDay: number | null = null
        const activeVariants = variantResult.data ?? []
        const sizeTotals = new Map<string, number>()
        const variantsWithSizeConfiguration = new Set<string>()
        for (const size of sizeResult.data ?? []) {
          variantsWithSizeConfiguration.add(size.variant_id)
          if (!size.is_active) continue
          sizeTotals.set(size.variant_id, (sizeTotals.get(size.variant_id) ?? 0) + Number(size.stock_quantity || 0))
        }
        const currentStockForVariant = (variant: (typeof activeVariants)[number]) =>
          variantsWithSizeConfiguration.has(variant.id)
            ? (sizeTotals.get(variant.id) ?? 0)
            : Number(variant.stock_quantity || 0)
        if (!variantResult.error && !sizeResult.error) {
          const variantsExistingAtDayStart = activeVariants.filter(
            (variant) => new Date(variant.created_at).getTime() < startOfDay.getTime(),
          )

          if (variantsExistingAtDayStart.length === 0) {
            criticalVariantsAtStartOfDay = 0
          } else {
            const historicalVariantIds = variantsExistingAtDayStart.map((variant) => variant.id)
            const movementsResult = await supabase
              .from('stock_movements')
              .select('variant_id, quantity_change')
              .in('variant_id', historicalVariantIds)
              .gte('created_at', startOfDay.toISOString())

            if (!active) return

            if (movementsResult.error) {
              queryErrors.push(movementsResult.error)
            } else {
              const movementTotals = new Map<string, number>()
              for (const movement of movementsResult.data ?? []) {
                if (!movement.variant_id) continue
                movementTotals.set(
                  movement.variant_id,
                  (movementTotals.get(movement.variant_id) ?? 0) + Number(movement.quantity_change || 0),
                )
              }

              criticalVariantsAtStartOfDay = variantsExistingAtDayStart.filter((variant) => {
                const stockAtDayStart = currentStockForVariant(variant) - (movementTotals.get(variant.id) ?? 0)
                return stockAtDayStart <= Number(variant.low_stock_threshold)
              }).length
            }
          }
        }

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

        const sumSalesColumn = (
          orders: Array<{ total_amount: number | string | null; subtotal: number | string | null; shipping_cost: number | string | null; sales_recognized_at: string | null }> | null,
          column: 'total_amount' | 'subtotal' | 'shipping_cost',
        ) => (orders ?? []).reduce((total, order) => total + (Number(order[column]) || 0), 0)

        const todaySales = sumSalesColumn(salesResult.data, 'total_amount')
        const yesterdaySales = sumSalesColumn(yesterdaySalesResult.data, 'total_amount')
        const todayProductSales = sumSalesColumn(salesResult.data, 'subtotal')
        const yesterdayProductSales = sumSalesColumn(yesterdaySalesResult.data, 'subtotal')
        const todayShippingSales = sumSalesColumn(salesResult.data, 'shipping_cost')
        const yesterdayShippingSales = sumSalesColumn(yesterdaySalesResult.data, 'shipping_cost')

        const criticalVariants = activeVariants.filter(
          (variant) => currentStockForVariant(variant) <= Number(variant.low_stock_threshold),
        ).length

        setSummary({
          todaySales,
          yesterdaySales,
          todayProductSales,
          yesterdayProductSales,
          todayShippingSales,
          yesterdayShippingSales,
          pendingOrders: pendingResult.data?.length ?? 0,
          pendingCreatedToday: pendingTodayResult.data?.length ?? 0,
          pendingCreatedYesterday: pendingYesterdayResult.data?.length ?? 0,
          criticalVariants,
          criticalVariantsAtStartOfDay,
          bestSeller,
        })
      } catch (error) {
        console.error('Gagal memuat dashboard:', error)

        if (active) {
          setDataError('Dashboard gagal memuat data. Silakan muat ulang.')
        }
      } finally {
        if (active) {
          setSummaryLoading(false)
        }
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
      await showAppConfirm({
        title: 'Gagal keluar',
        description: 'Silakan coba kembali.',
        tone: 'warning',
        icon: 'alert',
        confirmLabel: 'Mengerti',
        showCancel: false,
      })
      return
    }

    navigate('/admin/login', { replace: true })
  }

  const statItems = [
    {
      label: 'Omzet Hari Ini',
      value: summaryLoading ? '—' : formatRupiah(summary.todaySales),
      trend: summaryLoading ? null : getTrendInfo(summary.todaySales, summary.yesterdaySales, true),
      context: 'Produk + ongkir · dibanding kemarin',
      details: [
        { label: 'Omzet kemarin', value: summaryLoading ? '—' : formatRupiah(summary.yesterdaySales) },
        { label: 'Produk hari ini', value: summaryLoading ? '—' : formatRupiah(summary.todayProductSales) },
        { label: 'Ongkir hari ini', value: summaryLoading ? '—' : formatRupiah(summary.todayShippingSales) },
      ],
    },
    {
      label: 'Penjualan Produk Hari Ini',
      value: summaryLoading ? '—' : formatRupiah(summary.todayProductSales),
      trend: summaryLoading ? null : getTrendInfo(summary.todayProductSales, summary.yesterdayProductSales, true),
      context: 'Nilai produk saja',
      details: [
        { label: 'Produk kemarin', value: summaryLoading ? '—' : formatRupiah(summary.yesterdayProductSales) },
      ],
    },
    {
      label: 'Total Ongkir Hari Ini',
      value: summaryLoading ? '—' : formatRupiah(summary.todayShippingSales),
      trend: summaryLoading ? null : getTrendInfo(summary.todayShippingSales, summary.yesterdayShippingSales, true),
      context: 'Ongkir dari pesanan yang sudah lunas',
      details: [
        { label: 'Ongkir kemarin', value: summaryLoading ? '—' : formatRupiah(summary.yesterdayShippingSales) },
      ],
    },
    {
      label: 'Pesanan Perlu Diperiksa',
      value: summaryLoading ? '—' : String(summary.pendingOrders),
      trend: summaryLoading ? null : getTrendInfo(summary.pendingCreatedToday, summary.pendingCreatedYesterday, false),
      context: 'Pesanan baru hari ini dibanding kemarin',
      details: [
        { label: 'Baru hari ini', value: summaryLoading ? '—' : String(summary.pendingCreatedToday) },
        { label: 'Baru kemarin', value: summaryLoading ? '—' : String(summary.pendingCreatedYesterday) },
      ],
    },
    {
      label: 'Varian Stok Kritis',
      value: summaryLoading ? '—' : String(summary.criticalVariants),
      trend: summaryLoading ? null : getTrendInfo(summary.criticalVariants, summary.criticalVariantsAtStartOfDay, false),
      context: 'Dibanding perkiraan kondisi awal hari',
      details: [
        {
          label: 'Perkiraan awal hari',
          value: summaryLoading
            ? '—'
            : summary.criticalVariantsAtStartOfDay === null
              ? 'Belum tersedia'
              : String(summary.criticalVariantsAtStartOfDay),
        },
      ],
    },
    {
      label: 'Produk Terlaris',
      value: summaryLoading ? '—' : summary.bestSeller,
      trend: null,
      context: 'Berdasarkan unit dari transaksi lunas',
      details: [
        { label: 'Dasar perhitungan', value: 'Unit transaksi lunas' },
      ],
    },
  ]

  return (
    <main className="admin-shell">
      <AdminSidebar activeItem="dashboard" onLogout={handleLogout} />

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
              <span>Admin Toko</span>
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

        {storageCapacityAlert && (
          <section className={`admin-storage-dashboard-alert ${storageCapacityAlert.tone}`} role="alert">
            <div>
              <strong>{storageCapacityAlert.tone === 'critical' ? 'Penyimpanan kritis' : storageCapacityAlert.tone === 'warning' ? 'Penyimpanan hampir penuh' : 'Perhatikan kapasitas penyimpanan'}</strong>
              <p>
                Database: {storageCapacityAlert.databasePercent.toFixed(1)}% · Storage file: {storageCapacityAlert.storagePercent.toFixed(1)}% dari acuan Free. Buat arsip laporan dan periksa penggunaan sebelum kapasitas bertambah.
              </p>
            </div>
            <button type="button" onClick={() => navigate('/admin/storage')}>Buka Penyimpanan</button>
          </section>
        )}

        <section className="admin-stat-grid">
          {statItems.map((item, index) => {
            const isExpanded = expandedStatLabel === item.label
            return (
              <article
                className={`admin-stat-card is-expandable ${isExpanded ? 'is-open' : ''}`}
                key={item.label}
              >
                <div className="admin-stat-card-top">
                  <span>{item.label}</span>
                  <button
                    type="button"
                    className="admin-expand-toggle admin-expand-toggle-compact"
                    aria-expanded={isExpanded}
                    aria-controls={`dashboard-stat-detail-${index}`}
                    onClick={() => setExpandedStatLabel((current) => (current === item.label ? null : item.label))}
                  >
                    <span>{isExpanded ? 'Tutup' : 'Detail'}</span>
                    <svg className="admin-expand-chevron" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M5 7.5L10 12.5L15 7.5" />
                    </svg>
                  </button>
                </div>
                <strong>{item.value}</strong>
                <div
                  id={`dashboard-stat-detail-${index}`}
                  className={`admin-expand-panel ${isExpanded ? 'is-open' : ''}`}
                  aria-hidden={!isExpanded}
                >
                  <div className="admin-expand-panel-inner">
                    <div className="admin-stat-card-detail">
                      {item.trend && (
                        <div className={`admin-stat-trend ${item.trend.tone}`} aria-label={item.trend.text}>
                          <span className="admin-stat-trend-symbol" aria-hidden="true">{item.trend.symbol}</span>
                          <span>{item.trend.text}</span>
                        </div>
                      )}
                      <p className="admin-stat-context">{item.context}</p>
                      {item.details.length > 0 && (
                        <div className="admin-stat-detail-rows">
                          {item.details.map((row) => (
                            <div className="admin-stat-detail-row" key={row.label}>
                              <span>{row.label}</span>
                              <b>{row.value}</b>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </article>
            )
          })}
        </section>

        <section className="admin-next-panel">
          <div className="admin-next-panel-header">
            <div>
              <p className="admin-eyebrow">RINGKASAN TOKO</p>
              <h2>Data operasional Ononan Batik</h2>
            </div>
            <button
              type="button"
              className="admin-expand-toggle"
              aria-expanded={showOperationalDetail}
              aria-controls="dashboard-operational-detail"
              onClick={() => setShowOperationalDetail((current) => !current)}
            >
              <span>{showOperationalDetail ? 'Tutup Detail' : 'Lihat Detail'}</span>
              <svg className="admin-expand-chevron" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M5 7.5L10 12.5L15 7.5" />
              </svg>
            </button>
          </div>
          <div
            id="dashboard-operational-detail"
            className={`admin-expand-panel ${showOperationalDetail ? 'is-open' : ''}`}
            aria-hidden={!showOperationalDetail}
          >
            <div className="admin-expand-panel-inner">
              <div className="admin-next-panel-body">
                <p>
                  Omzet menghitung subtotal produk ditambah ongkos kirim pada transaksi berstatus lunas yang dibuat hari ini. Dua komponen tersebut juga ditampilkan secara terpisah.
                  Pesanan perlu diperiksa mencakup pesanan online yang masih menunggu konfirmasi admin. Stok kritis menghitung varian
                  aktif yang stoknya sama dengan atau di bawah batas minimum.
                </p>
                <p>
                  Angka akan bertambah ketika transaksi dan data produk yang valid
                  sudah dimasukkan. Belum ada transaksi palsu yang ditambahkan.
                </p>
              </div>
            </div>
          </div>
        </section>

        <p className="admin-dashboard-footnote">
          Ringkasan awal · Gunakan menu transaksi untuk memeriksa detail
          setelah modul transaksi tersedia.
        </p>
      </section>
    </main>
  )
}
