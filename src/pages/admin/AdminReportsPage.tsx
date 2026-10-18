import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../../lib/supabaseClient'
import AdminSidebar from './AdminSidebar'
import './Admin.css'
import './AdminReports.css'

type ReportPeriod = 'week' | 'month' | 'year'

type PaidOrder = {
  id: string
  created_at: string
  total_amount: number | string | null
  channel: string
}

type SalesItem = {
  order_id: string
  product_name_snapshot: string
  quantity: number | string
  line_total: number | string
}

type SalesPoint = {
  key: string
  label: string
  total: number
}

type BestSeller = {
  name: string
  quantity: number
}

type TrendTone = 'positive' | 'negative' | 'neutral'
type TrendInfo = { symbol: string; text: string; tone: TrendTone }

type ReportData = {
  totalSales: number
  transactionCount: number
  unitsSold: number
  totalSalesTrend: TrendInfo
  transactionCountTrend: TrendInfo
  unitsSoldTrend: TrendInfo
  comparisonLabel: string
  salesSeries: SalesPoint[]
  bestSellers: BestSeller[]
  rangeLabel: string
}

const PERIOD_OPTIONS: { value: ReportPeriod; label: string }[] = [
  { value: 'week', label: 'Mingguan' },
  { value: 'month', label: 'Bulanan' },
  { value: 'year', label: 'Tahunan' },
]

const TEST_PRODUCT_PATTERN = /TEST TRANSAKSI|JANGAN DIJUAL/i

function getTrendInfo(current: number, previous: number): TrendInfo {
  if (current === previous) {
    return { symbol: '→', text: 'Tetap · 0%', tone: 'neutral' }
  }

  const wentUp = current > previous
  if (previous === 0) {
    return {
      symbol: wentUp ? '↑' : '↓',
      text: wentUp ? 'Aktivitas baru' : 'Turun',
      tone: wentUp ? 'positive' : 'negative',
    }
  }

  const percentage = Math.abs(((current - previous) / Math.abs(previous)) * 100)
  const formatted = new Intl.NumberFormat('id-ID', {
    maximumFractionDigits: 1,
    minimumFractionDigits: 0,
  }).format(percentage)

  return {
    symbol: wentUp ? '↑' : '↓',
    text: `${wentUp ? 'Naik' : 'Turun'} ${formatted}%`,
    tone: wentUp ? 'positive' : 'negative',
  }
}

function getComparisonRange(period: ReportPeriod, currentStart: Date) {
  const end = new Date(currentStart)
  let start: Date

  if (period === 'week') {
    start = new Date(currentStart)
    start.setDate(start.getDate() - 7)
  } else if (period === 'month') {
    start = new Date(currentStart.getFullYear(), currentStart.getMonth() - 1, 1)
  } else {
    start = new Date(currentStart.getFullYear() - 1, 0, 1)
  }

  return { start, end }
}

function getComparisonLabel(period: ReportPeriod) {
  if (period === 'week') return 'dibanding 7 hari sebelumnya'
  if (period === 'month') return 'dibanding bulan sebelumnya'
  return 'dibanding tahun sebelumnya'
}

function formatRupiah(value: number) {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(value)
}

function dateKey(date: Date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function monthKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
}

function localMidnight(date: Date) {
  const result = new Date(date)
  result.setHours(0, 0, 0, 0)
  return result
}

function getDateRange(period: ReportPeriod, now = new Date()) {
  const today = localMidnight(now)
  let start = new Date(today)
  let end = new Date(today)

  if (period === 'week') {
    start.setDate(start.getDate() - 6)
    end.setDate(end.getDate() + 1)
  } else if (period === 'month') {
    start = new Date(today.getFullYear(), today.getMonth(), 1)
    end = new Date(today.getFullYear(), today.getMonth() + 1, 1)
  } else {
    start = new Date(today.getFullYear(), 0, 1)
    end = new Date(today.getFullYear() + 1, 0, 1)
  }

  return { start, end }
}

function createBuckets(period: ReportPeriod, start: Date, end: Date): SalesPoint[] {
  const buckets: SalesPoint[] = []
  const formatter = new Intl.DateTimeFormat('id-ID', { weekday: 'short', day: 'numeric' })
  const monthFormatter = new Intl.DateTimeFormat('id-ID', { month: 'short' })

  if (period === 'year') {
    for (let month = 0; month < 12; month += 1) {
      const date = new Date(start.getFullYear(), month, 1)
      buckets.push({
        key: monthKey(date),
        label: monthFormatter.format(date),
        total: 0,
      })
    }
    return buckets
  }

  for (const date = new Date(start); date < end; date.setDate(date.getDate() + 1)) {
    buckets.push({
      key: dateKey(date),
      label: period === 'week' ? formatter.format(date) : String(date.getDate()),
      total: 0,
    })
  }

  return buckets
}

function getRangeLabel(period: ReportPeriod, now: Date) {
  if (period === 'week') return '7 hari terakhir'
  if (period === 'month') {
    return new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric' }).format(now)
  }
  return `Tahun ${now.getFullYear()}`
}

export default function AdminReportsPage() {
  const navigate = useNavigate()
  const [period, setPeriod] = useState<ReportPeriod>('month')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [report, setReport] = useState<ReportData | null>(null)

  useEffect(() => {
    let active = true

    async function loadReport() {
      setLoading(true)
      setError('')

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
          .select('role, is_active')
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

        const now = new Date()
        const { start, end } = getDateRange(period, now)
        const previousRange = getComparisonRange(period, start)
        // Ambil periode aktif dan periode sebelumnya dalam satu kueri agar tren
        // selalu membandingkan rentang yang setara untuk mingguan/bulanan/tahunan.
        const { data: orderRows, error: ordersError } = await supabase
          .from('orders')
          .select('id, created_at, total_amount, channel')
          .eq('payment_status', 'paid')
          .neq('fulfillment_status', 'cancelled')
          .gte('created_at', previousRange.start.toISOString())
          .lt('created_at', end.toISOString())
          .order('created_at', { ascending: true })

        if (!active) return
        if (ordersError) throw new Error(`Data transaksi: ${ordersError.message}`)

        const orders = (orderRows ?? []) as PaidOrder[]
        let items: SalesItem[] = []

        if (orders.length > 0) {
          const { data: itemRows, error: itemsError } = await supabase
            .from('order_items')
            .select('order_id, product_name_snapshot, quantity, line_total')
            .in('order_id', orders.map((order) => order.id))

          if (!active) return
          if (itemsError) throw new Error(`Detail produk terjual: ${itemsError.message}`)
          items = (itemRows ?? []) as SalesItem[]
        }

        // Transaksi uji tidak dihitung sebagai penjualan nyata atau produk terlaris.
        const testOrderIds = new Set(
          items
            .filter((item) => TEST_PRODUCT_PATTERN.test(item.product_name_snapshot))
            .map((item) => item.order_id),
        )
        const validOrders = orders.filter((order) => !testOrderIds.has(order.id))
        const validItems = items.filter(
          (item) => !testOrderIds.has(item.order_id) && !TEST_PRODUCT_PATTERN.test(item.product_name_snapshot),
        )

        const currentOrders = validOrders.filter((order) => {
          const timestamp = new Date(order.created_at).getTime()
          return timestamp >= start.getTime() && timestamp < end.getTime()
        })
        const previousOrders = validOrders.filter((order) => {
          const timestamp = new Date(order.created_at).getTime()
          return timestamp >= previousRange.start.getTime() && timestamp < previousRange.end.getTime()
        })
        const currentOrderIds = new Set(currentOrders.map((order) => order.id))
        const previousOrderIds = new Set(previousOrders.map((order) => order.id))
        const currentItems = validItems.filter((item) => currentOrderIds.has(item.order_id))
        const previousItems = validItems.filter((item) => previousOrderIds.has(item.order_id))

        const currentTotalSales = currentOrders.reduce(
          (total, order) => total + (Number(order.total_amount) || 0), 0,
        )
        const previousTotalSales = previousOrders.reduce(
          (total, order) => total + (Number(order.total_amount) || 0), 0,
        )
        const currentUnitsSold = currentItems.reduce(
          (total, item) => total + (Number(item.quantity) || 0), 0,
        )
        const previousUnitsSold = previousItems.reduce(
          (total, item) => total + (Number(item.quantity) || 0), 0,
        )

        const salesSeries = createBuckets(period, start, end)
        const bucketByKey = new Map(salesSeries.map((bucket) => [bucket.key, bucket]))

        for (const order of currentOrders) {
          const orderDate = new Date(order.created_at)
          const key = period === 'year' ? monthKey(orderDate) : dateKey(orderDate)
          const bucket = bucketByKey.get(key)
          if (bucket) bucket.total += Number(order.total_amount) || 0
        }

        const sellerTotals = new Map<string, number>()
        for (const item of currentItems) {
          const name = item.product_name_snapshot.trim() || 'Produk tanpa nama'
          sellerTotals.set(name, (sellerTotals.get(name) ?? 0) + (Number(item.quantity) || 0))
        }

        const bestSellers = [...sellerTotals.entries()]
          .map(([name, quantity]) => ({ name, quantity }))
          .sort((a, b) => b.quantity - a.quantity || a.name.localeCompare(b.name, 'id'))
          .slice(0, 5)

        if (!active) return
        setReport({
          totalSales: currentTotalSales,
          transactionCount: currentOrders.length,
          unitsSold: currentUnitsSold,
          totalSalesTrend: getTrendInfo(currentTotalSales, previousTotalSales),
          transactionCountTrend: getTrendInfo(currentOrders.length, previousOrders.length),
          unitsSoldTrend: getTrendInfo(currentUnitsSold, previousUnitsSold),
          comparisonLabel: getComparisonLabel(period),
          salesSeries,
          bestSellers,
          rangeLabel: getRangeLabel(period, now),
        })
      } catch (loadError) {
        console.error('Gagal memuat laporan penjualan:', loadError)
        if (active) {
          setReport(null)
          setError(
            loadError instanceof Error
              ? `Laporan belum dapat dimuat. ${loadError.message}`
              : 'Laporan belum dapat dimuat. Silakan periksa koneksi database.',
          )
        }
      } finally {
        if (active) setLoading(false)
      }
    }

    void loadReport()
    return () => {
      active = false
    }
  }, [period, navigate])

  async function handleLogout() {
    const { error: logoutError } = await supabase.auth.signOut()
    if (logoutError) {
      window.alert('Gagal keluar. Silakan coba kembali.')
      return
    }
    navigate('/admin/login', { replace: true })
  }

  const largestSalesPoint = Math.max(0, ...(report?.salesSeries.map((point) => point.total) ?? []))
  const largestSellerCount = Math.max(0, ...(report?.bestSellers.map((seller) => seller.quantity) ?? []))

  return (
    <main className="admin-shell">
      <AdminSidebar activeItem="reports" onLogout={handleLogout} />

      <section className="admin-main">
        <header className="admin-report-toolbar">
          <div>
            <p className="admin-eyebrow">PENJUALAN TOKO</p>
            <h1>Laporan</h1>
            <p className="admin-report-intro">
              Ringkasan penjualan online dan offline berdasarkan transaksi yang sudah lunas.
            </p>
          </div>
          <div className="admin-report-periods" role="group" aria-label="Periode laporan">
            {PERIOD_OPTIONS.map((option) => (
              <button
                key={option.value}
                className={`admin-report-period-button ${period === option.value ? 'active' : ''}`}
                type="button"
                aria-pressed={period === option.value}
                onClick={() => setPeriod(option.value)}
              >
                {option.label}
              </button>
            ))}
          </div>
        </header>

        {error && <div className="admin-data-warning" role="alert">{error}</div>}

        {loading ? (
          <section className="admin-report-panel"><div className="admin-report-empty">Memuat laporan penjualan...</div></section>
        ) : report ? (
          <>
            <section className="admin-report-summary-grid" aria-label="Ringkasan penjualan">
              <article className="admin-report-summary-card">
                <span>Total Penjualan</span>
                <strong>{formatRupiah(report.totalSales)}</strong>
                <div className={`admin-report-trend ${report.totalSalesTrend.tone}`} aria-label={report.totalSalesTrend.text}>
                  <span className="admin-report-trend-symbol" aria-hidden="true">{report.totalSalesTrend.symbol}</span>
                  <span>{report.totalSalesTrend.text}</span>
                </div>
                <p>{report.rangeLabel}</p>
                <p className="admin-report-card-context">{report.comparisonLabel}</p>
              </article>
              <article className="admin-report-summary-card">
                <span>Transaksi Lunas</span>
                <strong>{report.transactionCount.toLocaleString('id-ID')}</strong>
                <div className={`admin-report-trend ${report.transactionCountTrend.tone}`} aria-label={report.transactionCountTrend.text}>
                  <span className="admin-report-trend-symbol" aria-hidden="true">{report.transactionCountTrend.symbol}</span>
                  <span>{report.transactionCountTrend.text}</span>
                </div>
                <p>Pesanan online dan offline</p>
                <p className="admin-report-card-context">{report.comparisonLabel}</p>
              </article>
              <article className="admin-report-summary-card">
                <span>Barang Terjual</span>
                <strong>{report.unitsSold.toLocaleString('id-ID')}</strong>
                <div className={`admin-report-trend ${report.unitsSoldTrend.tone}`} aria-label={report.unitsSoldTrend.text}>
                  <span className="admin-report-trend-symbol" aria-hidden="true">{report.unitsSoldTrend.symbol}</span>
                  <span>{report.unitsSoldTrend.text}</span>
                </div>
                <p>Jumlah unit dari transaksi lunas</p>
                <p className="admin-report-card-context">{report.comparisonLabel}</p>
              </article>
            </section>

            <section className="admin-report-panel">
              <div className="admin-report-panel-heading">
                <div>
                  <h2>Grafik Penjualan</h2>
                  <p>{period === 'week' ? 'Total penjualan per hari selama 7 hari terakhir.' : period === 'month' ? 'Total penjualan per hari pada bulan berjalan.' : 'Total penjualan per bulan pada tahun berjalan.'}</p>
                </div>
                <span className="admin-report-count-note">{report.rangeLabel}</span>
              </div>

              {report.salesSeries.length > 0 && largestSalesPoint > 0 ? (
                <div className="admin-report-chart-scroll">
                  <div className="admin-report-chart" style={{ minWidth: `${Math.max(report.salesSeries.length * 32, 320)}px` }} role="img" aria-label="Grafik total penjualan menurut periode">
                    {report.salesSeries.map((point) => {
                      const height = largestSalesPoint > 0 ? (point.total / largestSalesPoint) * 100 : 0
                      return (
                        <div className="admin-report-chart-column" key={point.key} title={`${point.label}: ${formatRupiah(point.total)}`}>
                          <span className="admin-report-chart-value">{point.total > 0 ? new Intl.NumberFormat('id-ID', { notation: 'compact', maximumFractionDigits: 1 }).format(point.total) : ''}</span>
                          <div className="admin-report-chart-track">
                            <div className={`admin-report-chart-bar ${point.total === 0 ? 'empty' : ''}`} style={{ height: `${height}%` }} />
                          </div>
                          <span className="admin-report-chart-label">{point.label}</span>
                        </div>
                      )
                    })}
                  </div>
                </div>
              ) : (
                <div className="admin-report-empty">Belum ada penjualan lunas pada periode ini.</div>
              )}
            </section>

            <section className="admin-report-panel">
              <div className="admin-report-panel-heading">
                <div>
                  <h2>Produk Terlaris</h2>
                  <p>Diurutkan berdasarkan jumlah unit yang terjual pada periode terpilih.</p>
                </div>
              </div>
              {report.bestSellers.length > 0 ? (
                <div className="admin-report-best-sellers">
                  {report.bestSellers.map((seller, index) => (
                    <div className="admin-report-best-row" key={seller.name}>
                      <span className="admin-report-best-name">{index + 1}. {seller.name}</span>
                      <div className="admin-report-best-track" aria-hidden="true">
                        <div className="admin-report-best-bar" style={{ width: `${largestSellerCount > 0 ? (seller.quantity / largestSellerCount) * 100 : 0}%` }} />
                      </div>
                      <span className="admin-report-best-count">{seller.quantity.toLocaleString('id-ID')} unit</span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="admin-report-empty">Belum ada produk yang terjual pada periode ini.</div>
              )}
              <p className="admin-report-footnote">
                Hanya pesanan berstatus lunas yang dihitung. Transaksi uji yang memakai nama produk “TEST TRANSAKSI - JANGAN DIJUAL” sengaja dikecualikan agar tidak memengaruhi angka penjualan.
              </p>
            </section>
          </>
        ) : null}
      </section>
    </main>
  )
}
