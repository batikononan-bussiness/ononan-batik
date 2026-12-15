import { showAppConfirm } from '../../lib/showAppConfirm'
import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../../lib/supabaseClient'
import AdminSidebar from './AdminSidebar'
import SearchIcon from '../../components/SearchIcon'
import AdminEmptySearchState from '../../components/AdminEmptySearchState'
import '../../SearchStyles.css'
import './Admin.css'
import './AdminReports.css'
import './AdminExpandDetail.css'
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
  fulfillment_status?: string | null
  rejection_reason?: string | null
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

const REPORT_PIE_COLORS = ['#60402D', '#8A6247', '#B18B6A', '#D0B69B', '#9B806A', '#D9C9B8']

function createPieSlicePath(
  centerX: number,
  centerY: number,
  radius: number,
  startAngle: number,
  endAngle: number,
) {
  const toRadians = (degrees: number) => (degrees * Math.PI) / 180
  const startX = centerX + radius * Math.cos(toRadians(startAngle))
  const startY = centerY + radius * Math.sin(toRadians(startAngle))
  const endX = centerX + radius * Math.cos(toRadians(endAngle))
  const endY = centerY + radius * Math.sin(toRadians(endAngle))
  const largeArcFlag = endAngle - startAngle > 180 ? 1 : 0

  return `M ${centerX} ${centerY} L ${startX} ${startY} A ${radius} ${radius} 0 ${largeArcFlag} 1 ${endX} ${endY} Z`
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
  bestSellerOthersQuantity: number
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
  const [expandedReviewId, setExpandedReviewId] = useState<string | null>(null)
  const [expandedReportOrderId, setExpandedReportOrderId] = useState<string | null>(null)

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
          const reviewOrderIds = [...new Set((reviewRows ?? []).map((review) => String(review.order_id)).filter(Boolean))]
          let reviewOrderInfo: Array<{ id: string; fulfillment_status: string; rejection_reason: string | null }> = []
          if (reviewOrderIds.length > 0) {
            const { data: relatedOrders, error: relatedOrdersError } = await supabase
              .from('orders')
              .select('id, fulfillment_status, rejection_reason')
              .in('id', reviewOrderIds)
            if (relatedOrdersError) {
              console.warn('Status pesanan pada daftar ulasan belum dapat dimuat:', relatedOrdersError.message)
            } else {
              reviewOrderInfo = (relatedOrders ?? []) as typeof reviewOrderInfo
            }
          }
          const reviewOrderInfoById = new Map(reviewOrderInfo.map((order) => [order.id, order]))
          setCustomerReviews((reviewRows ?? []).map((review) => {
            const relatedOrder = reviewOrderInfoById.get(String(review.order_id))
            return {
              ...(review as CustomerReview),
              fulfillment_status: relatedOrder?.fulfillment_status ?? null,
              rejection_reason: relatedOrder?.rejection_reason ?? null,
            }
          }))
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

        const rankedSellers = [...sellerTotals.entries()]
          .map(([name, quantity]) => ({ name, quantity }))
          .filter((seller) => seller.quantity > 0)
          .sort((a, b) => b.quantity - a.quantity || a.name.localeCompare(b.name, 'id'))
        const bestSellers = rankedSellers.slice(0, 5)
        const bestSellerOthersQuantity = rankedSellers
          .slice(5)
          .reduce((total, seller) => total + seller.quantity, 0)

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
          bestSellerOthersQuantity,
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
    const confirmed = await showAppConfirm({
  title: exclude
    ? 'Keluarkan transaksi dari laporan?'
    : 'Masukkan transaksi ke laporan?',
  description: exclude
    ? `Transaksi ${order.order_number} akan dikeluarkan dari laporan.`
    : `Transaksi ${order.order_number} akan dimasukkan kembali ke laporan.`,
  details:
    'Data transaksi tidak dihapus. Perubahan akan memengaruhi omzet, jumlah transaksi, dan produk terlaris.',
  confirmLabel: exclude ? 'Keluarkan dari laporan' : 'Masukkan ke laporan',
  cancelLabel: 'Batal',
  tone: exclude ? 'warning' : 'success',
  icon: exclude ? 'archive' : 'check',
})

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
  const salesChartSize = { width: 760, height: 280, left: 72, right: 20, top: 20, bottom: 42 }
  const salesPlotWidth = salesChartSize.width - salesChartSize.left - salesChartSize.right
  const salesPlotHeight = salesChartSize.height - salesChartSize.top - salesChartSize.bottom
  const salesChartSeries = report?.salesSeries ?? []
  const salesChartScaleMax = Math.max(largestSalesPoint, 1)
  const salesChartCoordinates = salesChartSeries.map((point, index) => ({
    ...point,
    x: salesChartSize.left + (salesChartSeries.length <= 1
      ? salesPlotWidth / 2
      : (index / (salesChartSeries.length - 1)) * salesPlotWidth),
    y: salesChartSize.top + ((salesChartScaleMax - point.total) / salesChartScaleMax) * salesPlotHeight,
  }))
  const salesLinePath = salesChartCoordinates
    .map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x} ${point.y}`)
    .join(' ')
  const salesAreaPath = salesChartCoordinates.length > 1
    ? `${salesLinePath} L ${salesChartCoordinates[salesChartCoordinates.length - 1].x} ${salesChartSize.height - salesChartSize.bottom} L ${salesChartCoordinates[0].x} ${salesChartSize.height - salesChartSize.bottom} Z`
    : ''
  const salesAxisTicks = Array.from({ length: 5 }, (_, index) => ({
    value: salesChartScaleMax * (1 - index / 4),
    y: salesChartSize.top + (salesPlotHeight * index) / 4,
  }))
  const salesLabelStep = Math.max(1, Math.ceil(salesChartSeries.length / 7))

  const pieEntries = [
    ...(report?.bestSellers ?? []).filter((seller) => seller.quantity > 0),
    ...((report?.bestSellerOthersQuantity ?? 0) > 0
      ? [{ name: 'Produk lainnya', quantity: report?.bestSellerOthersQuantity ?? 0 }]
      : []),
  ]
  const pieTotalUnits = pieEntries.reduce((total, seller) => total + seller.quantity, 0)
  let nextPieAngle = -90
  const pieSlices = pieEntries.map((seller, index) => {
    const startAngle = nextPieAngle
    const endAngle = startAngle + (pieTotalUnits > 0 ? (seller.quantity / pieTotalUnits) * 360 : 0)
    nextPieAngle = endAngle
    return {
      ...seller,
      color: REPORT_PIE_COLORS[index % REPORT_PIE_COLORS.length],
      startAngle,
      endAngle,
    }
  })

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

            <div className="admin-report-charts-grid">
              <section className="admin-report-panel admin-report-sales-panel">
                <div className="admin-report-panel-heading">
                  <div>
                    <h2>Grafik Penjualan</h2>
                    <p>{period === 'week' ? 'Total penjualan per hari selama 7 hari terakhir.' : period === 'month' ? 'Total penjualan per hari pada bulan berjalan.' : 'Total penjualan per bulan pada tahun berjalan.'}</p>
                  </div>
                  <span className="admin-report-count-note">{report.rangeLabel}</span>
                </div>

                {report.salesSeries.length > 0 && largestSalesPoint > 0 ? (
                  <div className="admin-report-line-chart-wrap">
                    <svg
                      className="admin-report-line-chart"
                      viewBox={`0 0 ${salesChartSize.width} ${salesChartSize.height}`}
                      role="img"
                      aria-label="Grafik garis total penjualan menurut periode"
                      preserveAspectRatio="xMidYMid meet"
                    >
                      <defs>
                        <linearGradient id="admin-report-sales-gradient" x1="0" x2="0" y1="0" y2="1">
                          <stop offset="0%" stopColor="#9b7657" stopOpacity="0.55" />
                          <stop offset="100%" stopColor="#9b7657" stopOpacity="0.02" />
                        </linearGradient>
                      </defs>
                      <title>Grafik Penjualan</title>
                      <desc>Tren total penjualan untuk {report.rangeLabel}, dihitung dari transaksi lunas yang tidak dibatalkan dan tidak dikecualikan.</desc>
                      {salesAxisTicks.map((tick, index) => (
                        <g key={`sales-tick-${index}`}>
                          <line
                            x1={salesChartSize.left}
                            x2={salesChartSize.width - salesChartSize.right}
                            y1={tick.y}
                            y2={tick.y}
                            className="admin-report-line-gridline"
                          />
                          <text x={salesChartSize.left - 10} y={tick.y + 4} textAnchor="end" className="admin-report-line-axis-label">
                            Rp {new Intl.NumberFormat('id-ID', { notation: 'compact', maximumFractionDigits: 1 }).format(tick.value)}
                          </text>
                        </g>
                      ))}
                      {salesAreaPath && <path d={salesAreaPath} className="admin-report-line-area" />}
                      {salesLinePath && <path d={salesLinePath} className="admin-report-line-path" />}
                      {salesChartCoordinates.map((point, index) => (
                        <g key={point.key}>
                          <circle cx={point.x} cy={point.y} r={point.total > 0 ? 4.5 : 2.5} className="admin-report-line-point">
                            <title>{point.label}: {formatRupiah(point.total)}</title>
                          </circle>
                          {(index === 0 || index === salesChartCoordinates.length - 1 || index % salesLabelStep === 0) && (
                            <text
                              x={point.x}
                              y={salesChartSize.height - 13}
                              textAnchor="middle"
                              className="admin-report-line-axis-label"
                            >
                              {point.label}
                            </text>
                          )}
                        </g>
                      ))}
                    </svg>
                  </div>
                ) : (
                  <div className="admin-report-empty">Belum ada penjualan lunas pada periode ini.</div>
                )}
              </section>

              <section className="admin-report-panel admin-report-sellers-panel">
                <div className="admin-report-panel-heading">
                  <div>
                    <h2>Produk Terlaris</h2>
                    <p>Komposisi unit produk yang terjual pada periode terpilih.</p>
                  </div>
                  <span className="admin-report-count-note">{pieTotalUnits.toLocaleString('id-ID')} unit</span>
                </div>

                {pieSlices.length > 0 ? (
                  <div className="admin-report-pie-layout">
                    <svg className="admin-report-pie-chart" viewBox="0 0 220 220" role="img" aria-label="Diagram lingkaran komposisi produk terlaris">
                      <title>Komposisi Produk Terlaris</title>
                      <desc>{pieSlices.map((slice) => `${slice.name}: ${slice.quantity} unit`).join('; ')}.</desc>
                      {pieSlices.length === 1 ? (
                        <circle cx="110" cy="110" r="94" fill={pieSlices[0].color} stroke="#fffaf4" strokeWidth="2" />
                      ) : pieSlices.map((slice) => (
                        <path
                          key={slice.name}
                          d={createPieSlicePath(110, 110, 94, slice.startAngle, slice.endAngle)}
                          fill={slice.color}
                          stroke="#fffaf4"
                          strokeWidth="2"
                        >
                          <title>{slice.name}: {slice.quantity} unit</title>
                        </path>
                      ))}
                    </svg>
                    <ul className="admin-report-pie-legend">
                      {pieSlices.map((slice, index) => (
                        <li key={`${slice.name}-${index}`}>
                          <span className="admin-report-pie-swatch" style={{ backgroundColor: slice.color }} aria-hidden="true" />
                          <span className="admin-report-pie-name">{slice.name}</span>
                          <strong>{slice.quantity.toLocaleString('id-ID')} unit</strong>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : (
                  <div className="admin-report-empty">Belum ada produk yang terjual pada periode ini.</div>
                )}
                <p className="admin-report-footnote">
                  Menampilkan lima produk teratas. Produk lainnya digabung agar diagram tetap mudah dibaca. Hanya pesanan lunas, tidak dibatalkan, dan tidak dikecualikan yang dihitung.
                </p>
              </section>
            </div>
          </>
        ) : null}

        <section className="admin-report-panel admin-customer-reviews-panel">
          <div className="admin-report-panel-heading admin-customer-reviews-heading">
            <div>
              <h2>Notifikasi & Ulasan Pelanggan</h2>
              <p>Rating, ulasan, dan laporan pelanggan dari halaman cek pesanan. Laporan pesanan yang ditolak admin ditandai di bawah.</p>
            </div>
            <button type="button" className="admin-outline-button" onClick={() => setReloadKey((key) => key + 1)} disabled={reviewsLoading}>
              {reviewsLoading ? 'Memuat...' : 'Muat ulang ulasan'}
            </button>
          </div>
          {reviewsError && <div className="admin-data-warning" role="alert">{reviewsError}</div>}
          {reviewsLoading ? (
            <div className="admin-report-empty">Memuat ulasan pelanggan...</div>
          ) : customerReviews.length === 0 ? (
            <div className="admin-report-empty">Belum ada rating, ulasan, atau laporan dari pelanggan. Masukan yang dikirim melalui halaman cek pesanan akan muncul di sini.</div>
          ) : (
            <>
              <div className="admin-customer-reviews-summary">
                <strong>{customerReviews.length} ulasan terbaru</strong>
                <span>Rata-rata dari daftar terbaru: {(
                  customerReviews.reduce((sum, review) => sum + Number(review.rating || 0), 0) / customerReviews.length
                ).toLocaleString('id-ID', { maximumFractionDigits: 1 })}/5 bintang</span>
              </div>
              <div className="admin-expand-list">
                {customerReviews.map((review) => {
                  const isExpanded = expandedReviewId === review.id
                  const isRejectionReport = review.fulfillment_status === 'cancelled' && Boolean(review.rejection_reason)
                  return (
                    <article className={`admin-expand-item ${isExpanded ? 'is-open' : ''}`} key={review.id}>
                      <div className="admin-expand-summary">
                        <div className="admin-expand-summary-main">
                          <div className="admin-expand-primary">
                            <div className="admin-expand-title-row">
                              <span className="admin-expand-title">{review.customer_name || 'Pelanggan'}</span>
                              <span className={`admin-expand-pill ${isRejectionReport ? 'rejected' : 'neutral'}`}>
                                {isRejectionReport ? 'Laporan · Pesanan ditolak admin' : 'Rating / ulasan'}
                              </span>
                            </div>
                            <span className="admin-expand-subtitle">Pesanan {review.order_number}</span>
                          </div>
                          <div className="admin-expand-meta">
                            <span className="admin-expand-rating-badge" aria-label={`Rating ${review.rating} dari 5 bintang`}>
                              <span aria-hidden="true">★</span>
                              {review.rating}/5
                            </span>
                          </div>
                        </div>
                        <button
                          type="button"
                          className="admin-expand-toggle"
                          aria-expanded={isExpanded}
                          aria-controls={`report-review-detail-${review.id}`}
                          onClick={() => setExpandedReviewId((current) => (current === review.id ? null : review.id))}
                        >
                          <span>{isExpanded ? 'Tutup Detail' : 'Lihat Detail'}</span>
                          <svg className="admin-expand-chevron" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <path d="M5 7.5L10 12.5L15 7.5" />
                          </svg>
                        </button>
                      </div>

                      <div
                        id={`report-review-detail-${review.id}`}
                        className={`admin-expand-panel ${isExpanded ? 'is-open' : ''}`}
                        aria-hidden={!isExpanded}
                      >
                        <div className="admin-expand-panel-inner">
                          <div className="admin-expand-body">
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
                          </div>
                        </div>
                      </div>
                    </article>
                  )
                })}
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
            <div className="admin-expand-list">
              {recentOrders.map((order) => {
                const reportEligible = isReportEligibleOrder(order)
                const isExpanded = expandedReportOrderId === order.id
                const isExcluded = reportEligible && order.exclude_from_reports
                const statusLabel = order.fulfillment_status === 'cancelled'
                  ? order.rejection_reason ? 'Ditolak' : 'Dibatalkan'
                  : order.payment_status === 'paid' ? 'Lunas' : 'Menunggu konfirmasi'
                const statusTone = order.fulfillment_status === 'cancelled'
                  ? 'rejected'
                  : order.payment_status === 'paid' ? 'paid' : 'pending'
                const displayAmount = order.payment_status === 'paid'
                  ? formatRupiah(Number(order.total_amount) || 0)
                  : formatRupiah(Number(order.subtotal) || 0)

                return (
                  <article
                    key={order.id}
                    className={`admin-expand-item ${isExpanded ? 'is-open' : ''} ${isExcluded ? 'is-excluded' : ''}`}
                  >
                    <div className="admin-expand-summary">
                      <div className="admin-expand-summary-main">
                        <div className="admin-expand-primary">
                          <div className="admin-expand-title-row">
                            <span className="admin-expand-title">{order.order_number}</span>
                            <span className="admin-expand-pill neutral">
                              {order.channel === 'online' ? 'Online' : 'Offline'}
                            </span>
                            <span className={`admin-expand-pill ${statusTone}`}>{statusLabel}</span>
                            {isExcluded && (
                              <span className="admin-expand-pill rejected">Dikecualikan</span>
                            )}
                          </div>
                          <span className="admin-expand-subtitle">{order.customer_name}</span>
                        </div>
                        <div className="admin-expand-meta">
                          <span className="admin-expand-price">{displayAmount}</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        className="admin-expand-toggle"
                        aria-expanded={isExpanded}
                        aria-controls={`report-order-detail-${order.id}`}
                        onClick={() => setExpandedReportOrderId((current) => (current === order.id ? null : order.id))}
                      >
                        <span>{isExpanded ? 'Tutup Detail' : 'Lihat Detail'}</span>
                        <svg className="admin-expand-chevron" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="M5 7.5L10 12.5L15 7.5" />
                        </svg>
                      </button>
                    </div>

                    <div
                      id={`report-order-detail-${order.id}`}
                      className={`admin-expand-panel ${isExpanded ? 'is-open' : ''}`}
                      aria-hidden={!isExpanded}
                    >
                      <div className="admin-expand-panel-inner">
                        <div className="admin-expand-body">
                          <div className="admin-expand-detail-grid">
                            <div className="admin-expand-detail-field">
                              <span>Tanggal</span>
                              <strong>{new Date(order.payment_status === 'paid' && order.sales_recognized_at ? order.sales_recognized_at : order.created_at).toLocaleDateString('id-ID')}</strong>
                            </div>
                            <div className="admin-expand-detail-field">
                              <span>Nomor Pesanan</span>
                              <strong>{order.order_number}</strong>
                              <small>{order.channel === 'online' ? 'Online' : 'Offline'}</small>
                            </div>
                            <div className="admin-expand-detail-field">
                              <span>Pelanggan</span>
                              <strong>{order.customer_name}</strong>
                            </div>
                            <div className="admin-expand-detail-field">
                              <span>Status Pesanan</span>
                              <strong>{statusLabel}</strong>
                            </div>
                            <div className="admin-expand-detail-field">
                              <span>Nilai Produk</span>
                              <strong>{formatRupiah(Number(order.subtotal) || 0)}</strong>
                            </div>
                            <div className="admin-expand-detail-field">
                              <span>Ongkir</span>
                              <strong>{order.shipping_confirmed_at ? formatRupiah(Number(order.shipping_cost) || 0) : 'Belum ditentukan'}</strong>
                            </div>
                            <div className="admin-expand-detail-field">
                              <span>Total</span>
                              <strong>{order.payment_status === 'paid' ? formatRupiah(Number(order.total_amount) || 0) : 'Belum final'}</strong>
                            </div>
                            <div className="admin-expand-detail-field">
                              <span>Status Laporan</span>
                              <strong>{!reportEligible ? 'Belum dihitung' : order.exclude_from_reports ? 'Dikecualikan' : 'Masuk laporan'}</strong>
                            </div>
                          </div>
                          <div className="admin-expand-actions">
                            {reportEligible ? (
                              <button
                                type="button"
                                className={`admin-outline-button ${order.exclude_from_reports ? '' : 'admin-report-exclude-button'}`}
                                onClick={() => void handleToggleReportExclusion(order)}
                                disabled={updatingOrderId === order.id}
                              >
                                {updatingOrderId === order.id ? 'Menyimpan...' : order.exclude_from_reports ? 'Masukkan kembali' : 'Keluarkan'}
                              </button>
                            ) : (
                              <span className="admin-report-ineligible">Belum memenuhi syarat perhitungan laporan</span>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  </article>
                )
              })}
            </div>
          )}
          <p className="admin-report-footnote">Mengeluarkan transaksi hanya mengubah apakah transaksi dihitung oleh Dashboard dan Laporan. Data transaksi, detail item, pembayaran, dan catatan stok tidak dihapus. Untuk memulihkan cadangan atau menandai transaksi, gunakan Pengaturan.</p>
        </section>
      </section>
    </main>
  )
}
