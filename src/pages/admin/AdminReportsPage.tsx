import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../../lib/supabaseClient'
import AdminSidebar from './AdminSidebar'
import SearchIcon from '../../components/SearchIcon'
import AdminEmptySearchState from '../../components/AdminEmptySearchState'
import '../../SearchStyles.css'
import './Admin.css'
import './AdminReports.css'
import '../../AdminSearchFix.css'

type ReportPeriod = 'week' | 'month' | 'year'

type PaidOrder = {
  id: string
  sales_recognized_at: string
  subtotal: number | string | null
  shipping_cost: number | string | null
  total_amount: number | string | null
  channel: string
}

type ReportOrderRow = {
  id: string
  order_number: string
  created_at: string
  sales_recognized_at: string | null
  channel: string
  customer_name: string
  payment_status: string
  fulfillment_status: string
  subtotal: number | string | null
  shipping_cost: number | string | null
  total_amount: number | string | null
  rejection_reason: string | null
  shipping_confirmed_at: string | null
  exclude_from_reports: boolean
}

function isReportEligibleOrder(order: ReportOrderRow) {
  return order.payment_status === 'paid'
    && order.fulfillment_status !== 'cancelled'
    && Boolean(order.sales_recognized_at)
}

type CustomerReview = {
  id: string
  order_id: string
  order_number: string
  customer_name: string
  rating: number
  review_text: string | null
  created_at: string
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
  productSales: number
  shippingSales: number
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
  const [reloadKey, setReloadKey] = useState(0)
  const [recentOrders, setRecentOrders] = useState<ReportOrderRow[]>([])
  const [recentOrdersLoading, setRecentOrdersLoading] = useState(true)
  const [recentOrdersError, setRecentOrdersError] = useState('')
  const [reportActionMessage, setReportActionMessage] = useState('')
  const [updatingOrderId, setUpdatingOrderId] = useState<string | null>(null)
  const [historySearch, setHistorySearch] = useState('')
  const [searchedOrderNumber, setSearchedOrderNumber] = useState('')
  const [searchingHistory, setSearchingHistory] = useState(false)
  const [customerReviews, setCustomerReviews] = useState<CustomerReview[]>([])
  const [reviewsLoading, setReviewsLoading] = useState(true)
  const [reviewsError, setReviewsError] = useState('')

  useEffect(() => {
    let active = true

    async function loadReport() {
      setLoading(true)
      setRecentOrdersLoading(true)
      setReviewsLoading(true)
      setReviewsError('')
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

        const { data: reviewRows, error: reviewsQueryError } = await supabase
          .from('order_reviews')
          .select('id, order_id, order_number, customer_name, rating, review_text, created_at')
          .order('created_at', { ascending: false })
          .limit(50)

        if (!active) return
        if (reviewsQueryError) {
          setCustomerReviews([])
          setReviewsError(`Ulasan belum dapat dimuat: ${reviewsQueryError.message}. Pastikan SQL migrasi rating sudah dijalankan.`)
        } else {
          setCustomerReviews((reviewRows ?? []) as CustomerReview[])
          setReviewsError('')
        }
        setReviewsLoading(false)

        const { data: recentRows, error: recentRowsError } = await supabase
          .from('orders')
          .select('id, order_number, created_at, sales_recognized_at, channel, customer_name, payment_status, fulfillment_status, subtotal, shipping_cost, total_amount, rejection_reason, shipping_confirmed_at, exclude_from_reports')
          .order('created_at', { ascending: false })
          .limit(100)

        if (!active) return
        if (recentRowsError) {
          setRecentOrdersError(`Daftar transaksi tidak dapat dimuat: ${recentRowsError.message}`)
        } else {
          setRecentOrdersError('')
          setRecentOrders((recentRows ?? []) as ReportOrderRow[])
        }
        setRecentOrdersLoading(false)

        const now = new Date()
        const { start, end } = getDateRange(period, now)
        const previousRange = getComparisonRange(period, start)
        // Ambil periode aktif dan periode sebelumnya dalam satu kueri agar tren
        // selalu membandingkan rentang yang setara untuk mingguan/bulanan/tahunan.
        const { data: orderRows, error: ordersError } = await supabase
          .from('orders')
          .select('id, sales_recognized_at, subtotal, shipping_cost, total_amount, channel')
          .eq('payment_status', 'paid')
          .neq('fulfillment_status', 'cancelled')
          .eq('exclude_from_reports', false)
          .gte('sales_recognized_at', previousRange.start.toISOString())
          .lt('sales_recognized_at', end.toISOString())
          .order('sales_recognized_at', { ascending: true })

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

        // Pengecualian laporan tersimpan pada orders.exclude_from_reports.
        // Ini membuat status yang dikelola admin konsisten antara grafik dan daftar transaksi.
        const currentOrders = orders.filter((order) => {
          const timestamp = new Date(order.sales_recognized_at).getTime()
          return timestamp >= start.getTime() && timestamp < end.getTime()
        })
        const previousOrders = orders.filter((order) => {
          const timestamp = new Date(order.sales_recognized_at).getTime()
          return timestamp >= previousRange.start.getTime() && timestamp < previousRange.end.getTime()
        })
        const currentOrderIds = new Set(currentOrders.map((order) => order.id))
        const previousOrderIds = new Set(previousOrders.map((order) => order.id))
        const currentItems = items.filter((item) => currentOrderIds.has(item.order_id))
        const previousItems = items.filter((item) => previousOrderIds.has(item.order_id))

        const currentTotalSales = currentOrders.reduce(
          (total, order) => total + (Number(order.total_amount) || 0), 0,
        )
        const previousTotalSales = previousOrders.reduce(
          (total, order) => total + (Number(order.total_amount) || 0), 0,
        )
        const currentProductSales = currentOrders.reduce(
          (total, order) => total + (Number(order.subtotal) || 0), 0,
        )
        const currentShippingSales = currentOrders.reduce(
          (total, order) => total + (Number(order.shipping_cost) || 0), 0,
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
          const orderDate = new Date(order.sales_recognized_at)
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
          productSales: currentProductSales,
          shippingSales: currentShippingSales,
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
        if (active) {
          setLoading(false)
          setReviewsLoading(false)
        }
      }
    }

    void loadReport()
    return () => {
      active = false
    }
  }, [period, navigate, reloadKey])

  async function handleLogout() {
    const { error: logoutError } = await supabase.auth.signOut()
    if (logoutError) {
      window.alert('Gagal keluar. Silakan coba kembali.')
      return
    }
    navigate('/admin/login', { replace: true })
  }

  async function handleSearchTransactions(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSearchingHistory(true)
    setRecentOrdersLoading(true)
    setRecentOrdersError('')
    try {
      let query = supabase
        .from('orders')
        .select('id, order_number, created_at, sales_recognized_at, channel, customer_name, payment_status, fulfillment_status, subtotal, shipping_cost, total_amount, rejection_reason, shipping_confirmed_at, exclude_from_reports')
        .order('created_at', { ascending: false })
        .limit(100)

      const orderNumberQuery = historySearch.trim()
      if (orderNumberQuery) query = query.ilike('order_number', `%${orderNumberQuery}%`)
      const { data, error: searchError } = await query
      if (searchError) throw new Error(searchError.message)
      setRecentOrders((data ?? []) as ReportOrderRow[])
      setSearchedOrderNumber(orderNumberQuery)
      setReportActionMessage(orderNumberQuery
        ? `Hasil pencarian nomor pesanan “${orderNumberQuery}”: ${data?.length ?? 0} transaksi.`
        : 'Menampilkan 100 transaksi terbaru.')
    } catch (searchError) {
      console.error('Pencarian riwayat transaksi gagal:', searchError)
      setRecentOrdersError(searchError instanceof Error ? searchError.message : 'Pencarian transaksi gagal.')
    } finally {
      setSearchingHistory(false)
      setRecentOrdersLoading(false)
    }
  }

  async function handleToggleReportExclusion(order: ReportOrderRow) {
    if (!isReportEligibleOrder(order)) {
      setReportActionMessage('Hanya transaksi yang sudah lunas dan belum dibatalkan atau ditolak yang dapat dimasukkan atau dikecualikan dari laporan.')
      return
    }
    const exclude = !order.exclude_from_reports
    const action = exclude ? 'mengeluarkan' : 'memasukkan kembali'
    const confirmed = window.confirm(
      `Yakin ingin ${action} transaksi ${order.order_number} ${exclude ? 'dari' : 'ke'} laporan?\n\nData transaksi tidak dihapus. Perubahan akan memengaruhi omzet, jumlah transaksi, dan produk terlaris.`,
    )
    if (!confirmed) return

    setUpdatingOrderId(order.id)
    setReportActionMessage('')
    try {
      const { error: actionError } = await supabase.rpc('admin_set_order_report_excluded', {
        p_order_id: order.id,
        p_excluded: exclude,
      })
      if (actionError) throw new Error(actionError.message)
      setReportActionMessage(`Transaksi ${order.order_number} berhasil ${exclude ? 'dikecualikan dari' : 'dimasukkan kembali ke'} laporan. Riwayat transaksi tetap tersimpan.`)
      setRecentOrders((current) => current.map((item) => item.id === order.id ? { ...item, exclude_from_reports: exclude } : item))
      setReloadKey((key) => key + 1)
    } catch (actionError) {
      console.error('Gagal mengubah status laporan transaksi:', actionError)
      setReportActionMessage(actionError instanceof Error ? `Perubahan gagal: ${actionError.message}. Pastikan SQL migrasi Pengaturan & Backup sudah dijalankan.` : 'Perubahan gagal. Pastikan SQL migrasi sudah dijalankan.')
    } finally {
      setUpdatingOrderId(null)
    }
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
                <span>Total Penjualan (Produk + Ongkir)</span>
                <strong>{formatRupiah(report.totalSales)}</strong>
                <div className={`admin-report-trend ${report.totalSalesTrend.tone}`} aria-label={report.totalSalesTrend.text}>
                  <span className="admin-report-trend-symbol" aria-hidden="true">{report.totalSalesTrend.symbol}</span>
                  <span>{report.totalSalesTrend.text}</span>
                </div>
                <p>{report.rangeLabel}</p>
                <p className="admin-report-card-context">{report.comparisonLabel}</p>
              </article>
              <article className="admin-report-summary-card">
                <span>Penjualan Produk</span>
                <strong>{formatRupiah(report.productSales)}</strong>
                <p>Subtotal seluruh produk pada pesanan lunas</p>
                <p className="admin-report-card-context">{report.rangeLabel}</p>
              </article>
              <article className="admin-report-summary-card">
                <span>Total Ongkos Kirim</span>
                <strong>{formatRupiah(report.shippingSales)}</strong>
                <p>Biaya kirim dari pesanan lunas</p>
                <p className="admin-report-card-context">{report.rangeLabel}</p>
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
                Hanya pesanan berstatus lunas, tidak dibatalkan, dan tidak dikecualikan oleh admin yang dihitung dalam laporan.
              </p>
            </section>
          </>
        ) : null}

        <section className="admin-report-panel admin-customer-reviews-panel">
          <div className="admin-report-panel-heading admin-customer-reviews-heading">
            <div>
              <h2>Notifikasi & Ulasan Pelanggan</h2>
              <p>Rating dan komentar yang dikirim pelanggan dari halaman cek pesanan. Ulasan bersifat opsional.</p>
            </div>
            <button type="button" className="admin-outline-button" onClick={() => setReloadKey((key) => key + 1)} disabled={reviewsLoading}>
              {reviewsLoading ? 'Memuat...' : 'Muat ulang ulasan'}
            </button>
          </div>
          {reviewsError && <div className="admin-data-warning" role="alert">{reviewsError}</div>}
          {reviewsLoading ? (
            <div className="admin-report-empty">Memuat ulasan pelanggan...</div>
          ) : customerReviews.length === 0 ? (
            <div className="admin-report-empty">Belum ada rating atau ulasan dari pelanggan. Pesanan tanpa ulasan tidak akan muncul di sini.</div>
          ) : (
            <>
              <div className="admin-customer-reviews-summary">
                <strong>{customerReviews.length} ulasan terbaru</strong>
                <span>Rata-rata dari daftar terbaru: {(
                  customerReviews.reduce((sum, review) => sum + Number(review.rating || 0), 0) / customerReviews.length
                ).toLocaleString('id-ID', { maximumFractionDigits: 1 })}/5 bintang</span>
              </div>
              <div className="admin-customer-reviews-list">
                {customerReviews.map((review) => (
                  <article className="admin-customer-review-card" key={review.id}>
                    <div className="admin-customer-review-topline">
                      <div>
                        <strong>{review.customer_name || 'Pelanggan'}</strong>
                        <span className="admin-customer-review-order">Pesanan {review.order_number}</span>
                      </div>
                      <time dateTime={review.created_at}>{new Date(review.created_at).toLocaleString('id-ID')}</time>
                    </div>
                    <div className="admin-customer-review-rating" aria-label={`Rating ${review.rating} dari 5 bintang`}>
                      {Array.from({ length: 5 }, (_, index) => <span key={index} className={index < Number(review.rating) ? 'active' : ''}>★</span>)}
                      <strong>{review.rating}/5</strong>
                    </div>
                    <p className="admin-customer-review-text">{review.review_text?.trim() ? review.review_text : 'Pelanggan memberi rating tanpa komentar tertulis.'}</p>
                  </article>
                ))}
              </div>
              <p className="admin-report-footnote">Ditampilkan maksimal 50 ulasan terbaru. Muat ulang untuk memeriksa kiriman baru.</p>
            </>
          )}
        </section>

        <section className="admin-report-panel admin-report-exclusion-panel">
          <div className="admin-report-panel-heading">
            <div>
              <h2>Riwayat transaksi dan laporan</h2>
              <p>100 transaksi terbaru. Keluarkan transaksi yang tidak ingin dihitung tanpa menghapus riwayatnya.</p>
            </div>
          </div>
          <form className="admin-report-history-search" onSubmit={handleSearchTransactions}>
            <label htmlFor="admin-report-order-search">Cari transaksi lama berdasarkan nomor pesanan</label>
            <div>
              <div className="admin-report-search-control">
                <SearchIcon className="admin-search-icon" />
                <input id="admin-report-order-search" value={historySearch} onChange={(event) => setHistorySearch(event.target.value)} maxLength={80} placeholder="Nomor pesanan..." autoComplete="off" />
              </div>
              <button type="submit" className="admin-action-button admin-report-search-submit" disabled={searchingHistory || recentOrdersLoading}>
                {!searchingHistory && <SearchIcon className="admin-report-search-submit-icon" />}
                {searchingHistory ? 'Mencari...' : 'Cari'}
              </button>
              <button type="button" className="admin-outline-button" disabled={searchingHistory || recentOrdersLoading} onClick={() => { setHistorySearch(''); setSearchedOrderNumber(''); setReportActionMessage(''); setReloadKey((key) => key + 1) }}>100 terbaru</button>
            </div>
          </form>
          {reportActionMessage && <div className="admin-report-action-message" role="status">{reportActionMessage}</div>}
          {recentOrdersError && <div className="admin-data-warning" role="alert">{recentOrdersError}</div>}
          {recentOrdersLoading ? (
            <div className="admin-report-empty">Memuat daftar transaksi...</div>
          ) : recentOrders.length === 0 ? (
            searchedOrderNumber ? (
              <AdminEmptySearchState
                kind="receipt"
                title="Nota tidak ditemukan"
                description={`Tidak ada transaksi yang cocok dengan nomor pesanan “${searchedOrderNumber}”. Periksa kembali nomor pesanan atau tampilkan transaksi terbaru.`}
                onClear={() => { setHistorySearch(''); setSearchedOrderNumber(''); setReportActionMessage(''); setReloadKey((key) => key + 1) }}
                clearLabel="Hapus pencarian"
              />
            ) : (
              <AdminEmptySearchState
                kind="receipt"
                title="Belum ada riwayat transaksi"
                description="Nota transaksi yang berhasil disimpan akan ditampilkan di bagian ini."
              />
            )
          ) : (
            <div className="admin-report-transactions-scroll">
              <table className="admin-report-transactions-table">
                <thead><tr><th>Tanggal</th><th>Nomor Pesanan</th><th>Pelanggan</th><th>Status Pesanan</th><th>Nilai Produk</th><th>Ongkir</th><th>Total</th><th>Status Laporan</th><th>Aksi</th></tr></thead>
                <tbody>
                  {recentOrders.map((order) => {
                    const reportEligible = isReportEligibleOrder(order)
                    return (
                      <tr key={order.id} className={reportEligible && order.exclude_from_reports ? 'excluded' : ''}>
                        <td>{new Date(order.payment_status === 'paid' && order.sales_recognized_at ? order.sales_recognized_at : order.created_at).toLocaleDateString('id-ID')}</td>
                        <td><strong>{order.order_number}</strong><small>{order.channel === 'online' ? 'Online' : 'Offline'}</small></td>
                        <td>{order.customer_name}</td>
                        <td>{order.fulfillment_status === 'cancelled' ? order.rejection_reason ? 'Ditolak' : 'Dibatalkan' : order.payment_status === 'paid' ? 'Lunas' : 'Menunggu konfirmasi'}</td>
                        <td>{formatRupiah(Number(order.subtotal) || 0)}</td>
                        <td>{order.shipping_confirmed_at ? formatRupiah(Number(order.shipping_cost) || 0) : 'Belum ditentukan'}</td>
                        <td>{order.payment_status === 'paid' ? formatRupiah(Number(order.total_amount) || 0) : 'Belum final'}</td>
                        <td>{!reportEligible ? 'Belum dihitung' : order.exclude_from_reports ? 'Dikecualikan' : 'Masuk laporan'}</td>
                        <td>{reportEligible ? <button type="button" className={`admin-outline-button ${order.exclude_from_reports ? '' : 'admin-report-exclude-button'}`} onClick={() => void handleToggleReportExclusion(order)} disabled={updatingOrderId === order.id}>{updatingOrderId === order.id ? 'Menyimpan...' : order.exclude_from_reports ? 'Masukkan kembali' : 'Keluarkan'}</button> : <span className="admin-report-ineligible">—</span>}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
          <p className="admin-report-footnote">Mengeluarkan transaksi hanya mengubah apakah transaksi dihitung oleh Dashboard dan Laporan. Data transaksi, detail item, pembayaran, dan catatan stok tidak dihapus. Untuk memulihkan cadangan atau menandai transaksi, gunakan Pengaturan.</p>
        </section>
      </section>
    </main>
  )
}
