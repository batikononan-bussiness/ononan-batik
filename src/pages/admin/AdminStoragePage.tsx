import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../../lib/supabaseClient'
import AdminSidebar from './AdminSidebar'
import './Admin.css'
import './AdminStorage.css'

type Feedback = { kind: 'success' | 'error' | 'info'; text: string } | null

type BucketUsage = { bucket_id: string; file_count: number; total_bytes: number }
type TableUsage = { table_name: string; total_bytes: number }
type StorageUsage = {
  database_bytes: number
  storage_bytes: number
  storage_object_count: number
  bucket_usage: BucketUsage[]
  largest_tables: TableUsage[]
  measured_at: string
}

type OrderRow = {
  id: string
  order_number: string
  created_at: string
  sales_recognized_at: string | null
  channel: string
  payment_status: string
  fulfillment_status: string
  subtotal: number | string | null
  shipping_cost: number | string | null
  total_amount: number | string | null
  exclude_from_reports: boolean
}

type OrderItemRow = {
  order_id: string
  product_name_snapshot: string
  variant_name_snapshot: string | null
  quantity: number | string
  unit_price: number | string
  line_total: number | string
}

type ArchivedTransaction = {
  order_number: string
  created_at: string
  sales_recognized_at: string | null
  channel: string
  payment_status: string
  fulfillment_status: string
  subtotal: number
  shipping_cost: number
  total_amount: number
  excluded_from_reports: boolean
  items: Array<{
    product_name: string
    variant_name: string
    quantity: number
    unit_price: number
    line_total: number
  }>
}

type MonthlySales = { period: string; label: string; order_count: number; revenue: number }
type ProductSales = { product_name: string; quantity: number; revenue: number }
type ReportArchive = {
  format: 'ononan-batik-report-archive'
  version: 1
  project: 'Ononan Batik'
  exported_at: string
  currency: 'IDR'
  summary: {
    total_orders: number
    recognized_sales_count: number
    total_sales: number
    product_sales: number
    shipping_sales: number
    total_units_sold: number
    pending_orders: number
    cancelled_orders: number
  }
  monthly_sales: MonthlySales[]
  top_products: ProductSales[]
  transactions: ArchivedTransaction[]
}

const DATABASE_FREE_LIMIT = 500_000_000
const STORAGE_FREE_LIMIT = 1_000_000_000
const MAX_ARCHIVE_FILE_BYTES = 25 * 1024 * 1024
const PAGE_SIZE = 1000
const MAX_EXPORT_ROWS = 100_000

function formatBytes(bytes: number) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  const exponent = Math.min(Math.floor(Math.log(bytes) / Math.log(1000)), units.length - 1)
  const value = bytes / 1000 ** exponent
  return `${new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 }).format(value)} ${units[exponent]}`
}

function formatRupiah(value: number) {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(value)
}

function formatDate(value: string | null | undefined) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return new Intl.DateTimeFormat('id-ID', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date)
}

function asNumber(value: unknown) {
  const result = Number(value)
  return Number.isFinite(result) ? result : 0
}

function getUsageStatus(percent: number) {
  if (percent >= 95) return { label: 'Kritis', tone: 'critical' }
  if (percent >= 85) return { label: 'Hampir penuh', tone: 'warning' }
  if (percent >= 70) return { label: 'Perhatian', tone: 'attention' }
  return { label: 'Normal', tone: 'normal' }
}

function downloadBlob(filename: string, contents: BlobPart, mimeType: string) {
  const blob = new Blob([contents], { type: mimeType })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1500)
}

function escapeHtml(value: unknown) {
  const entities: Record<string, string> = {
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }
  return String(value ?? '').replace(/[&<>"']/g, (character) => entities[character] ?? character)
}

function isReportArchive(value: unknown): value is ReportArchive {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const archive = value as Record<string, unknown>
  if (archive.format !== 'ononan-batik-report-archive' || archive.version !== 1 || archive.project !== 'Ononan Batik') return false
  if (!archive.summary || typeof archive.summary !== 'object' || Array.isArray(archive.summary)) return false
  const summary = archive.summary as Record<string, unknown>
  const numericSummaryKeys = [
    'total_orders', 'recognized_sales_count', 'total_sales', 'product_sales',
    'shipping_sales', 'total_units_sold', 'pending_orders', 'cancelled_orders',
  ]
  if (!numericSummaryKeys.every((key) => Number.isFinite(Number(summary[key])))) return false
  if (!Array.isArray(archive.monthly_sales) || !Array.isArray(archive.top_products) || !Array.isArray(archive.transactions)) return false
  if (archive.transactions.length > MAX_EXPORT_ROWS) return false
  const monthlyValid = archive.monthly_sales.every((row) => {
    if (!row || typeof row !== 'object') return false
    const item = row as Record<string, unknown>
    return typeof item.period === 'string' && typeof item.label === 'string'
      && Number.isFinite(Number(item.order_count)) && Number.isFinite(Number(item.revenue))
  })
  const productsValid = archive.top_products.every((row) => {
    if (!row || typeof row !== 'object') return false
    const item = row as Record<string, unknown>
    return typeof item.product_name === 'string'
      && Number.isFinite(Number(item.quantity)) && Number.isFinite(Number(item.revenue))
  })
  const transactionsValid = archive.transactions.every((row) => {
    if (!row || typeof row !== 'object') return false
    const item = row as Record<string, unknown>
    return typeof item.order_number === 'string'
      && typeof item.created_at === 'string'
      && typeof item.channel === 'string'
      && typeof item.payment_status === 'string'
      && typeof item.fulfillment_status === 'string'
      && Array.isArray(item.items)
      && item.items.every((entry) => {
        if (!entry || typeof entry !== 'object') return false
        const detail = entry as Record<string, unknown>
        return typeof detail.product_name === 'string'
          && typeof detail.variant_name === 'string'
          && Number.isFinite(Number(detail.quantity))
          && Number.isFinite(Number(detail.unit_price))
          && Number.isFinite(Number(detail.line_total))
      })
      && Number.isFinite(Number(item.total_amount))
  })
  return typeof archive.exported_at === 'string'
    && archive.currency === 'IDR'
    && monthlyValid && productsValid && transactionsValid
}

async function fetchAllOrders() {
  const rows: OrderRow[] = []
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const { data, error } = await supabase
      .from('orders')
      .select('id, order_number, created_at, sales_recognized_at, channel, payment_status, fulfillment_status, subtotal, shipping_cost, total_amount, exclude_from_reports')
      .order('created_at', { ascending: true })
      .range(offset, offset + PAGE_SIZE - 1)
    if (error) throw new Error(`Gagal membaca pesanan: ${error.message}`)
    const page = (data ?? []) as unknown as OrderRow[]
    rows.push(...page)
    if (page.length < PAGE_SIZE) break
    if (rows.length > MAX_EXPORT_ROWS) throw new Error('Jumlah pesanan melebihi batas ekspor aman 100.000 baris.')
  }
  return rows
}

async function fetchAllOrderItems() {
  const rows: OrderItemRow[] = []
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const { data, error } = await supabase
      .from('order_items')
      .select('order_id, product_name_snapshot, variant_name_snapshot, quantity, unit_price, line_total')
      .range(offset, offset + PAGE_SIZE - 1)
    if (error) throw new Error(`Gagal membaca detail pesanan: ${error.message}`)
    const page = (data ?? []) as unknown as OrderItemRow[]
    rows.push(...page)
    if (page.length < PAGE_SIZE) break
    if (rows.length > MAX_EXPORT_ROWS * 5) throw new Error('Jumlah detail pesanan terlalu besar untuk ekspor browser. Gunakan backup database melalui Supabase CLI.')
  }
  return rows
}

function buildReportArchive(orders: OrderRow[], items: OrderItemRow[]): ReportArchive {
  const itemsByOrder = new Map<string, OrderItemRow[]>()
  for (const item of items) {
    const list = itemsByOrder.get(item.order_id) ?? []
    list.push(item)
    itemsByOrder.set(item.order_id, list)
  }

  const eligibleOrders = orders.filter((order) =>
    order.payment_status === 'paid'
    && order.fulfillment_status !== 'cancelled'
    && Boolean(order.sales_recognized_at)
    && !order.exclude_from_reports,
  )
  const monthly = new Map<string, MonthlySales>()
  const productTotals = new Map<string, ProductSales>()
  let totalUnits = 0

  for (const order of eligibleOrders) {
    const date = new Date(order.sales_recognized_at as string)
    const period = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
    const label = new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric' }).format(date)
    const month = monthly.get(period) ?? { period, label, order_count: 0, revenue: 0 }
    month.order_count += 1
    month.revenue += asNumber(order.total_amount)
    monthly.set(period, month)

    for (const item of itemsByOrder.get(order.id) ?? []) {
      const name = item.product_name_snapshot.trim() || 'Produk tanpa nama'
      const product = productTotals.get(name) ?? { product_name: name, quantity: 0, revenue: 0 }
      const quantity = asNumber(item.quantity)
      product.quantity += quantity
      product.revenue += asNumber(item.line_total)
      productTotals.set(name, product)
      totalUnits += quantity
    }
  }

  const transactions: ArchivedTransaction[] = orders.map((order) => ({
    order_number: order.order_number,
    created_at: order.created_at,
    sales_recognized_at: order.sales_recognized_at,
    channel: order.channel,
    payment_status: order.payment_status,
    fulfillment_status: order.fulfillment_status,
    subtotal: asNumber(order.subtotal),
    shipping_cost: asNumber(order.shipping_cost),
    total_amount: asNumber(order.total_amount),
    excluded_from_reports: Boolean(order.exclude_from_reports),
    items: (itemsByOrder.get(order.id) ?? []).map((item) => ({
      product_name: item.product_name_snapshot,
      variant_name: item.variant_name_snapshot ?? '',
      quantity: asNumber(item.quantity),
      unit_price: asNumber(item.unit_price),
      line_total: asNumber(item.line_total),
    })),
  }))

  const monthlySales = [...monthly.values()].sort((a, b) => a.period.localeCompare(b.period))
  const topProducts = [...productTotals.values()]
    .sort((a, b) => b.quantity - a.quantity || b.revenue - a.revenue)
    .slice(0, 20)
  const totalSales = eligibleOrders.reduce((sum, order) => sum + asNumber(order.total_amount), 0)
  const productSales = eligibleOrders.reduce((sum, order) => sum + asNumber(order.subtotal), 0)
  const shippingSales = eligibleOrders.reduce((sum, order) => sum + asNumber(order.shipping_cost), 0)

  return {
    format: 'ononan-batik-report-archive',
    version: 1,
    project: 'Ononan Batik',
    exported_at: new Date().toISOString(),
    currency: 'IDR',
    summary: {
      total_orders: orders.length,
      recognized_sales_count: eligibleOrders.length,
      total_sales: totalSales,
      product_sales: productSales,
      shipping_sales: shippingSales,
      total_units_sold: totalUnits,
      pending_orders: orders.filter((order) => ['unpaid', 'proof_submitted', 'rejected'].includes(order.payment_status) && order.fulfillment_status !== 'cancelled').length,
      cancelled_orders: orders.filter((order) => order.fulfillment_status === 'cancelled').length,
    },
    monthly_sales: monthlySales,
    top_products: topProducts,
    transactions,
  }
}

export default function AdminStoragePage() {
  const navigate = useNavigate()
  const archiveInputRef = useRef<HTMLInputElement | null>(null)
  const [checking, setChecking] = useState(true)
  const [role, setRole] = useState('')
  const [usage, setUsage] = useState<StorageUsage | null>(null)
  const [usageLoading, setUsageLoading] = useState(false)
  const [usageError, setUsageError] = useState('')
  const [feedback, setFeedback] = useState<Feedback>(null)
  const [archive, setArchive] = useState<ReportArchive | null>(null)
  const [archiveFilename, setArchiveFilename] = useState('')
  const [archiveBusy, setArchiveBusy] = useState(false)
  const storageSections = [
    { id: 'storage-overview', label: 'Ringkasan' },
    { id: 'storage-archives', label: 'Laporan & Backup' },
    { id: 'storage-upgrade', label: 'Upgrade' },
  ]

  function jumpToSection(id: string) {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  async function loadUsage() {
    setUsageLoading(true)
    setUsageError('')
    try {
      const { data, error } = await supabase.rpc('admin_get_storage_usage')
      if (error) throw new Error(error.message)
      if (!data || typeof data !== 'object' || Array.isArray(data)) {
        throw new Error('Format data penggunaan tidak sesuai. Periksa migrasi database 04.')
      }
      const result = data as unknown as StorageUsage
      if (!Number.isFinite(Number(result.database_bytes)) || !Number.isFinite(Number(result.storage_bytes))) {
        throw new Error('Metrik ukuran database atau Storage tidak tersedia.')
      }
      setUsage(result)
    } catch (error) {
      console.error('Gagal memuat metrik penyimpanan:', error)
      setUsageError(error instanceof Error ? error.message : 'Metrik penyimpanan gagal dimuat.')
    } finally {
      setUsageLoading(false)
    }
  }

  useEffect(() => {
    let active = true
    async function checkAccess() {
      try {
        const { data: { session }, error: sessionError } = await supabase.auth.getSession()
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
        if (profileError || !profile || !profile.is_active || !['owner', 'admin'].includes(profile.role)) {
          await supabase.auth.signOut()
          if (active) navigate('/admin/login', { replace: true })
          return
        }
        setRole(profile.role)
        setChecking(false)
        await loadUsage()
      } catch (error) {
        console.error('Pemeriksaan akses penyimpanan gagal:', error)
        if (active) setUsageError('Halaman penyimpanan gagal dimuat. Muat ulang halaman.')
      } finally {
        if (active) setChecking(false)
      }
    }
    void checkAccess()
    return () => { active = false }
    // loadUsage is intentionally called once after the active admin check.
  }, [navigate])

  async function createArchiveFromDatabase() {
    const [orders, items] = await Promise.all([fetchAllOrders(), fetchAllOrderItems()])
    return { archive: buildReportArchive(orders, items), orderCount: orders.length, itemCount: items.length }
  }

  async function handlePrepareReport() {
    setArchiveBusy(true)
    setFeedback(null)
    try {
      const result = await createArchiveFromDatabase()
      setArchive(result.archive)
      setArchiveFilename('Laporan terbaru dari database')
      setFeedback({ kind: 'success', text: `Laporan siap diunduh. ${result.orderCount.toLocaleString('id-ID')} pesanan telah diproses. Pilih PDF atau Excel di bagian pratinjau laporan.` })
      window.setTimeout(() => document.getElementById('storage-archive-preview')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 100)
    } catch (error) {
      console.error('Pembuatan laporan gagal:', error)
      setFeedback({ kind: 'error', text: error instanceof Error ? error.message : 'Laporan gagal disiapkan.' })
    } finally {
      setArchiveBusy(false)
    }
  }

  async function handleCreateArchive() {
    setArchiveBusy(true)
    setFeedback(null)
    try {
      const result = await createArchiveFromDatabase()
      const json = JSON.stringify(result.archive, null, 2)
      downloadBlob(`ononan-batik-backup-web-${new Date().toISOString().slice(0, 10)}.json`, json, 'application/json;charset=utf-8')
      setArchive(result.archive)
      setArchiveFilename('Backup baru dari database')
      setFeedback({
        kind: 'success',
        text: `Backup arsip laporan berhasil dibuat: ${result.orderCount.toLocaleString('id-ID')} pesanan dan ${result.itemCount.toLocaleString('id-ID')} detail item. Simpan file JSON ini untuk dibuka kembali di menu Penyimpanan.`,
      })
    } catch (error) {
      console.error('Pembuatan backup website gagal:', error)
      setFeedback({ kind: 'error', text: error instanceof Error ? error.message : 'Backup website gagal dibuat.' })
    } finally {
      setArchiveBusy(false)
    }
  }

  function handleExportExcel() {
    if (!archive) return
    const rows: string[] = []
    const addRow = (cells: unknown[], header = false) => {
      rows.push(`<tr>${cells.map((cell) => `<${header ? 'th' : 'td'}>${escapeHtml(cell)}</${header ? 'th' : 'td'}>`).join('')}</tr>`)
    }
    addRow(['LAPORAN ONONAN BATIK'], true)
    addRow(['Tanggal backup', formatDate(archive.exported_at)])
    addRow(['Total omzet', formatRupiah(archive.summary.total_sales)])
    addRow(['Transaksi masuk laporan', archive.summary.recognized_sales_count])
    addRow(['Total pesanan tercatat', archive.summary.total_orders])
    addRow(['Unit terjual', archive.summary.total_units_sold])
    addRow([''])
    addRow(['OMZET PER BULAN'], true)
    addRow(['Periode', 'Jumlah transaksi', 'Omzet'], true)
    archive.monthly_sales.forEach((item) => addRow([item.label, item.order_count, item.revenue]))
    addRow([''])
    addRow(['PRODUK TERLARIS'], true)
    addRow(['Nama produk', 'Jumlah terjual', 'Omzet produk'], true)
    archive.top_products.forEach((item) => addRow([item.product_name, item.quantity, item.revenue]))
    addRow([''])
    addRow(['RINCIAN TRANSAKSI'], true)
    addRow(['Nomor pesanan', 'Tanggal', 'Saluran', 'Pembayaran', 'Status pesanan', 'Subtotal', 'Ongkir', 'Total', 'Rincian item'], true)
    archive.transactions.forEach((order) => addRow([
      order.order_number, formatDate(order.created_at), order.channel, order.payment_status,
      order.fulfillment_status, order.subtotal, order.shipping_cost, order.total_amount,
      order.items.map((item) => `${item.product_name} / ${item.variant_name} x${item.quantity}`).join('; '),
    ]))
    const workbook = `<!doctype html><html><head><meta charset="utf-8"><style>body{font-family:Arial,sans-serif;color:#2b211a}table{border-collapse:collapse;width:100%}td,th{border:1px solid #d9c8b8;padding:8px;text-align:left}th{background:#eadfd3;font-weight:bold}tr:nth-child(even) td{background:#fbf7f1}</style></head><body><table>${rows.join('')}</table></body></html>`
    downloadBlob(`ononan-batik-laporan-${new Date().toISOString().slice(0, 10)}.xls`, workbook, 'application/vnd.ms-excel;charset=utf-8')
    setFeedback({ kind: 'success', text: 'Laporan Excel berhasil diunduh. File berisi ringkasan, omzet bulanan, produk terlaris, dan rincian transaksi.' })
  }

  async function handleArchiveUpload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    setFeedback(null)
    if (!file) return
    if (file.size > MAX_ARCHIVE_FILE_BYTES) {
      event.target.value = ''
      setFeedback({ kind: 'error', text: 'Ukuran arsip laporan maksimal 25 MB.' })
      return
    }
    if (!file.name.toLowerCase().endsWith('.json')) {
      event.target.value = ''
      setFeedback({ kind: 'error', text: 'Pilih file arsip laporan JSON dari menu Penyimpanan Ononan Batik.' })
      return
    }
    setArchiveBusy(true)
    try {
      const parsed: unknown = JSON.parse(await file.text())
      if (!isReportArchive(parsed)) throw new Error('Format arsip tidak dikenali atau sebagian datanya tidak valid.')
      setArchive(parsed)
      setArchiveFilename(file.name)
      setFeedback({ kind: 'success', text: `Arsip ${file.name} berhasil dibuka untuk dilihat. Data hanya dibaca di browser dan tidak dimasukkan kembali ke transaksi aktif.` })
    } catch (error) {
      console.error('Arsip laporan gagal dibuka:', error)
      setFeedback({ kind: 'error', text: error instanceof Error ? error.message : 'File arsip tidak dapat dibaca.' })
    } finally {
      setArchiveBusy(false)
      event.target.value = ''
    }
  }


  async function handleLogout() {
    const { error } = await supabase.auth.signOut()
    if (error) {
      setFeedback({ kind: 'error', text: 'Gagal keluar. Silakan coba kembali.' })
      return
    }
    navigate('/admin/login', { replace: true })
  }

  if (checking) return <main className="admin-loading"><p>Memeriksa akses admin...</p></main>

  const databaseBytes = Math.max(0, Number(usage?.database_bytes ?? 0))
  const storageBytes = Math.max(0, Number(usage?.storage_bytes ?? 0))
  const databasePercent = (databaseBytes / DATABASE_FREE_LIMIT) * 100
  const storagePercent = (storageBytes / STORAGE_FREE_LIMIT) * 100
  const databaseStatus = getUsageStatus(databasePercent)
  const storageStatus = getUsageStatus(storagePercent)
  const maxMonthlyRevenue = Math.max(1, ...(archive?.monthly_sales.map((item) => item.revenue) ?? []))
  const maxProductQuantity = Math.max(1, ...(archive?.top_products.map((item) => item.quantity) ?? []))

  return (
    <main className="admin-shell">
      <AdminSidebar activeItem="storage" onLogout={handleLogout} />
      <section className="admin-main admin-storage-main">
        <header className="admin-topbar admin-storage-topbar">
          <div>
            <p className="admin-eyebrow">MONITORING SISTEM</p>
            <h1>Penyimpanan</h1>
            <p className="admin-storage-header-caption">Pantau kapasitas, lindungi data toko, dan kelola arsip dari satu tempat.</p>
          </div>
          <div className="admin-user">
            <div className="admin-user-avatar">A</div>
            <div><strong>Admin Ononan Batik</strong><span>Akses {role || 'admin'} aktif</span></div>
          </div>
        </header>

        <p className="admin-storage-intro">Pantau kapasitas toko, unduh laporan yang mudah dibaca di HP, dan simpan cadangan arsip website untuk dibuka kembali kapan saja.</p>
        <nav className="admin-storage-section-nav" aria-label="Bagian penyimpanan">
          {storageSections.map((item) => (
            <button key={item.id} type="button" onClick={() => jumpToSection(item.id)}>{item.label}</button>
          ))}
        </nav>
        {feedback && <div className={`admin-settings-notice ${feedback.kind}`} role={feedback.kind === 'error' ? 'alert' : 'status'}>{feedback.text}</div>}

        <section className="admin-storage-section" id="storage-overview">
          <div className="admin-storage-section-heading">
            <div>
              <p className="admin-eyebrow">KUOTA PROYEK</p>
              <h2>Ringkasan penggunaan</h2>
            </div>
            <button type="button" className="admin-outline-button admin-storage-refresh" onClick={() => void loadUsage()} disabled={usageLoading}>
              {usageLoading ? 'Memeriksa...' : '↻ Perbarui'}
            </button>
          </div>

          {usageError && <div className="admin-settings-notice error" role="alert">Metrik belum bisa dimuat: {usageError}. Pastikan migrasi SQL 04 sudah dijalankan.</div>}
          {usage && Math.max(databasePercent, storagePercent) >= 70 ? (
            <div className={`admin-storage-capacity-banner ${Math.max(databasePercent, storagePercent) >= 95 ? 'critical' : Math.max(databasePercent, storagePercent) >= 85 ? 'warning' : 'attention'}`} role="status">
              <strong>{Math.max(databasePercent, storagePercent) >= 95 ? 'Kapasitas kritis — segera periksa penggunaan.' : Math.max(databasePercent, storagePercent) >= 85 ? 'Penyimpanan hampir penuh.' : 'Penyimpanan perlu diperhatikan.'}</strong>
              <span>Buat backup laporan, periksa tabel atau bucket terbesar, lalu evaluasi data yang benar-benar aman untuk diarsipkan. Jangan menghapus data operasional secara langsung.</span>
            </div>
          ) : usage ? (
            <div className="admin-storage-capacity-banner normal" role="status">
              <strong>Penyimpanan masih dalam kondisi normal.</strong>
              <span>Pemakaian database dan file Storage masih di bawah ambang peringatan 70% dari acuan paket Free.</span>
            </div>
          ) : null}

          <div className="admin-storage-metric-grid">
            <article className="admin-storage-metric-card">
              <div className="admin-storage-metric-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                  <ellipse cx="12" cy="5" rx="7.5" ry="3" />
                  <path d="M4.5 5v6c0 1.66 3.36 3 7.5 3s7.5-1.34 7.5-3V5M4.5 11v6c0 1.66 3.36 3 7.5 3s7.5-1.34 7.5-3v-6" />
                </svg>
              </div>
              <div className="admin-storage-metric-title">Database PostgreSQL</div>
              <strong className="admin-storage-metric-value">{usage ? formatBytes(databaseBytes) : '—'}</strong>
              <div className="admin-storage-progress-track"><span className={`admin-storage-progress-fill ${databaseStatus.tone}`} style={{ width: `${Math.min(100, databasePercent)}%` }}/></div>
              <div className="admin-storage-metric-meta"><span>{usage ? `${databasePercent.toFixed(1)}% dari batas acuan Free` : 'Batas acuan Free: 500 MB'}</span><strong>{usage ? databaseStatus.label : 'Belum diperiksa'}</strong></div>
              <small>Database size saat ini, bukan ukuran disk/WAL dan bukan angka billing harian.</small>
            </article>

            <article className="admin-storage-metric-card">
              <div className="admin-storage-metric-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="3.5" y="4.5" width="17" height="15" rx="2" />
                  <path d="M7 9h10M7 13h10M7 17h5" />
                  <circle cx="17" cy="17" r=".8" fill="currentColor" stroke="none" />
                </svg>
              </div>
              <div className="admin-storage-metric-title">Supabase Storage</div>
              <strong className="admin-storage-metric-value">{usage ? formatBytes(storageBytes) : '—'}</strong>
              <div className="admin-storage-progress-track"><span className={`admin-storage-progress-fill ${storageStatus.tone}`} style={{ width: `${Math.min(100, storagePercent)}%` }}/></div>
              <div className="admin-storage-metric-meta"><span>{usage ? `${storagePercent.toFixed(1)}% dari batas acuan Free` : 'Batas acuan Free: 1 GB'}</span><strong>{usage ? storageStatus.label : 'Belum diperiksa'}</strong></div>
              <small>{usage ? `${Number(usage.storage_object_count ?? 0).toLocaleString('id-ID')} file terdaftar · estimasi ukuran objek saat ini.` : 'Menghitung metadata file Storage.'}</small>
            </article>
          </div>

          <p className="admin-storage-footnote">Batas 500 MB database dan 1 GB Storage adalah acuan paket Free. Ukuran Storage di sini dihitung dari metadata file saat ini, bukan rata-rata GB-hours pada halaman billing. Penggunaan dapat berbeda dari dashboard Supabase dan metrik billing diperbarui berkala. {usage?.measured_at ? `Pemeriksaan: ${formatDate(usage.measured_at)}.` : ''}</p>

          {usage?.largest_tables?.length ? (
            <div className="admin-storage-table-card">
              <h3>Tabel yang paling banyak menggunakan ruang</h3>
              <p>Perkiraan ukuran tabel beserta indeks dalam skema public.</p>
              <div className="admin-storage-table-list">
                {usage.largest_tables.slice(0, 8).map((table) => (
                  <div className="admin-storage-table-row" key={table.table_name}>
                    <span>{table.table_name}</span><strong>{formatBytes(Number(table.total_bytes) || 0)}</strong>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          {usage?.bucket_usage?.length ? (
            <div className="admin-storage-table-card">
              <h3>Penggunaan file per bucket</h3>
              <p>Foto produk dan bukti pembayaran tetap berada di Storage dan tidak disentuh oleh arsip laporan.</p>
              <div className="admin-storage-table-list">
                {usage.bucket_usage.map((bucket) => (
                  <div className="admin-storage-table-row" key={bucket.bucket_id}>
                    <span>{bucket.bucket_id} <small>({Number(bucket.file_count).toLocaleString('id-ID')} file)</small></span>
                    <strong>{formatBytes(Number(bucket.total_bytes) || 0)}</strong>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          <div className="admin-storage-service-note">
            <strong>Metrik lain seperti Egress, Log Ingestion, MAU, dan Realtime</strong>
            <span>Metrik tersebut tidak dihitung oleh database RPC ini. Buka halaman Usage resmi Supabase untuk angka billing dan batas layanan lainnya.</span>
            <a href="https://supabase.com/dashboard" target="_blank" rel="noreferrer">Buka Dashboard Supabase ↗</a>
          </div>
        </section>

        <section className="admin-storage-section admin-storage-exports" id="storage-archives">
          <div className="admin-storage-section-heading">
            <div>
              <p className="admin-eyebrow">LAPORAN & CADANGAN</p>
              <h2>Kelola laporan dan backup</h2>
              <p className="admin-storage-section-description">Pilih file sesuai kebutuhan. PDF dan Excel untuk dibaca, JSON untuk menyimpan arsip agar bisa dibuka kembali di website.</p>
            </div>
          </div>

          <div className="admin-storage-tools-grid admin-storage-tools-grid-three">
            <article className="admin-storage-tool-card admin-storage-report-card">
              <div className="admin-storage-tool-icon">▤</div>
              <p className="admin-eyebrow">LAPORAN SIAP DIBACA</p>
              <h2>Unduh laporan PDF / Excel</h2>
              <p>Siapkan laporan dari data transaksi, lalu pilih PDF untuk dokumen yang rapi atau Excel untuk melihat dan mengolah tabel di HP maupun komputer.</p>
              <div className="admin-storage-button-row">
                <button type="button" className="admin-action-button" onClick={() => void handlePrepareReport()} disabled={archiveBusy}>{archiveBusy ? 'Menyiapkan...' : 'Siapkan Laporan'}</button>
              </div>
              <span className="admin-storage-card-hint">Setelah laporan siap, tombol PDF dan Excel muncul di pratinjau.</span>
            </article>

            <article className="admin-storage-tool-card">
              <div className="admin-storage-tool-icon">↓</div>
              <p className="admin-eyebrow">BACKUP UNTUK WEBSITE</p>
              <h2>Simpan backup arsip laporan</h2>
              <p>File JSON menyimpan ringkasan, grafik, dan rincian transaksi untuk dibuka kembali melalui menu Penyimpanan. Simpan file ini di HP, Google Drive, atau tempat aman lainnya.</p>
              <div className="admin-storage-button-row">
                <button type="button" className="admin-outline-button" onClick={() => void handleCreateArchive()} disabled={archiveBusy}>{archiveBusy ? 'Membuat backup...' : 'Unduh Backup Arsip JSON'}</button>
              </div>
              <span className="admin-storage-card-hint">JSON ini untuk membuka kembali laporan di website, bukan untuk memulihkan transaksi aktif.</span>
            </article>

            <article className="admin-storage-tool-card">
              <div className="admin-storage-tool-icon">↑</div>
              <p className="admin-eyebrow">BUKA BACKUP LAMA</p>
              <h2>Lihat arsip dari file</h2>
              <p>Unggah file JSON arsip laporan Ononan Batik yang pernah disimpan. Grafik, ringkasan, dan tabel transaksi akan dibuka kembali dalam mode baca-saja.</p>
              <input ref={archiveInputRef} className="admin-storage-file-input-hidden" type="file" accept=".json,application/json" onChange={(event) => void handleArchiveUpload(event)} disabled={archiveBusy}/>
              <div className="admin-storage-button-row">
                <button type="button" className="admin-outline-button" onClick={() => archiveInputRef.current?.click()} disabled={archiveBusy}>{archiveBusy ? 'Membaca file...' : 'Pilih File Arsip JSON'}</button>
              </div>
              <span className="admin-storage-card-hint">File maksimal 25 MB. Tidak mengubah data transaksi aktif.</span>
            </article>
          </div>

          <div className="admin-storage-backup-note">
            <strong>Perlu diketahui</strong>
            <p>Backup JSON digunakan untuk melihat kembali arsip laporan di website. Untuk pemulihan seluruh database PostgreSQL dan file foto/bukti pembayaran, diperlukan backup teknis terpisah melalui Supabase. Proses tersebut tidak dijalankan dari halaman HP agar kredensial database tetap aman.</p>
          </div>
        </section>

        <section className="admin-storage-section admin-storage-upgrade-card" id="storage-upgrade">
          <div className="admin-storage-tool-icon">↗</div>
          <p className="admin-eyebrow">KAPASITAS LEBIH BESAR</p>
          <h2>Upgrade paket Supabase</h2>
          <p>Jika kebutuhan toko sudah melampaui kuota Free, upgrade dilakukan melalui Billing organisasi Supabase. Pembayaran dan status paket tetap diverifikasi oleh Supabase, bukan dengan mengunggah bukti pembayaran ke website toko.</p>
          <div className="admin-storage-upgrade-links">
            <a href="https://supabase.com/pricing" target="_blank" rel="noreferrer">Lihat paket dan harga ↗</a>
            <a href="https://supabase.com/dashboard" target="_blank" rel="noreferrer">Buka Billing Supabase ↗</a>
          </div>
          <p className="admin-storage-footnote">Website menampilkan batas Free sebagai acuan. Status paket aktual dan tagihan harus diperiksa di dashboard organisasi Supabase.</p>
        </section>

        {archive && (
          <section className="admin-storage-section admin-storage-archive-preview admin-storage-print-area" id="storage-archive-preview">
            <div className="admin-storage-section-heading admin-storage-no-print">
              <div>
                <p className="admin-eyebrow">MODE ARSIP · BACA SAJA</p>
                <h2>Dashboard laporan arsip</h2>
                <p className="admin-storage-archive-source">Sumber: {archiveFilename} · Dibuat {formatDate(archive.exported_at)}</p>
              </div>
            </div>
            <div className="admin-storage-archive-toolbar admin-storage-no-print">
              <button type="button" className="admin-action-button" onClick={() => window.print()}>Unduh / Simpan PDF</button>
              <button type="button" className="admin-outline-button" onClick={handleExportExcel}>Unduh Excel</button>
              <button type="button" className="admin-outline-button" onClick={() => { setArchive(null); setArchiveFilename('') }}>Tutup Laporan</button>
            </div>
            <div className="admin-storage-archive-heading-print">
              <h1>Arsip Laporan Ononan Batik</h1>
              <p>Dibuat: {formatDate(archive.exported_at)} · File: {archiveFilename}</p>
            </div>
            <div className="admin-storage-summary-grid">
              <article><span>Total omzet di laporan</span><strong>{formatRupiah(archive.summary.total_sales)}</strong></article>
              <article><span>Transaksi masuk laporan</span><strong>{archive.summary.recognized_sales_count.toLocaleString('id-ID')}</strong></article>
              <article><span>Unit terjual</span><strong>{archive.summary.total_units_sold.toLocaleString('id-ID')}</strong></article>
              <article><span>Total pesanan tercatat</span><strong>{archive.summary.total_orders.toLocaleString('id-ID')}</strong></article>
            </div>

            <div className="admin-storage-archive-grid">
              <article className="admin-storage-chart-card">
                <h3>Omzet per bulan</h3>
                {archive.monthly_sales.length === 0 ? <p className="admin-storage-empty">Belum ada transaksi yang masuk laporan.</p> : (
                  <div className="admin-storage-bars">
                    {archive.monthly_sales.map((item) => (
                      <div className="admin-storage-bar-row" key={item.period}>
                        <span>{item.label}</span>
                        <div className="admin-storage-bar-track"><i style={{ width: `${Math.max(1, (item.revenue / maxMonthlyRevenue) * 100)}%` }}/></div>
                        <strong>{formatRupiah(item.revenue)}</strong>
                      </div>
                    ))}
                  </div>
                )}
              </article>
              <article className="admin-storage-chart-card">
                <h3>Produk terlaris</h3>
                {archive.top_products.length === 0 ? <p className="admin-storage-empty">Belum ada produk terjual pada arsip ini.</p> : (
                  <div className="admin-storage-bars">
                    {archive.top_products.slice(0, 10).map((item) => (
                      <div className="admin-storage-bar-row" key={item.product_name}>
                        <span>{item.product_name}</span>
                        <div className="admin-storage-bar-track"><i style={{ width: `${Math.max(1, (item.quantity / maxProductQuantity) * 100)}%` }}/></div>
                        <strong>{item.quantity} unit</strong>
                      </div>
                    ))}
                  </div>
                )}
              </article>
            </div>

            <div className="admin-storage-archive-table-wrap">
              <h3>Rincian transaksi arsip</h3>
              <div className="admin-storage-table-scroll">
                <table className="admin-storage-archive-table">
                  <thead><tr><th>Nomor</th><th>Tanggal</th><th>Saluran</th><th>Pembayaran</th><th>Status</th><th>Total</th></tr></thead>
                  <tbody>
                    {archive.transactions.slice(0, 250).map((item) => (
                      <tr key={item.order_number}>
                        <td>{item.order_number}</td>
                        <td>{formatDate(item.sales_recognized_at || item.created_at)}</td>
                        <td>{item.channel}</td>
                        <td>{item.payment_status}</td>
                        <td>{item.fulfillment_status}</td>
                        <td>{formatRupiah(item.total_amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {archive.transactions.length > 250 && <p className="admin-storage-footnote">Menampilkan 250 dari {archive.transactions.length.toLocaleString('id-ID')} transaksi. Unduh CSV untuk melihat seluruh baris.</p>}
            </div>
            <p className="admin-storage-archive-disclaimer">Arsip ini merupakan salinan laporan baca-saja. Mengunggahnya tidak memulihkan, mengubah, atau menghapus transaksi pada database aktif.</p>
          </section>
        )}
      </section>
    </main>
  )
}
