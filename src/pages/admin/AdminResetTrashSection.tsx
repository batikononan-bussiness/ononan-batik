import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../../lib/supabaseClient'
import { showAppConfirm } from '../../lib/showAppConfirm'
import ToggleSwitch from '../../components/ToggleSwitch'
import './AdminExpandDetail.css'

type ResetScope = 'all' | 'online' | 'offline' | 'reviews_only'

type TrashCounts = {
  orders?: number
  order_items?: number
  payments?: number
  order_status_history?: number
  order_reviews?: number
  stock_movements?: number
}

type TrashBatch = {
  id: string
  scope: ResetScope
  include_stock_movements: boolean
  note: string | null
  counts: TrashCounts | null
  created_at: string
  restored_at: string | null
}

type ResetRpcResponse = {
  empty?: boolean
  batch_id?: string
  scope?: string
  counts?: TrashCounts
  message?: string
}

type RestoreRpcResponse = {
  orders_restored?: number
  order_items_restored?: number
  payments_restored?: number
  order_reviews_restored?: number
  stock_movements_restored?: number
  message?: string
}

type Props = {
  canManage: boolean
}

const SCOPE_OPTIONS: Array<{ value: ResetScope; label: string; description: string }> = [
  {
    value: 'all',
    label: 'Semua Laporan & Transaksi (Online + Offline)',
    description: 'Mereset seluruh pesanan online, transaksi offline, laporan penjualan, angka dashboard, dan ulasan pelanggan.',
  },
  {
    value: 'offline',
    label: 'Hanya Transaksi Offline',
    description: 'Mereset riwayat penjualan langsung (offline) beserta dampaknya pada laporan dan dashboard.',
  },
  {
    value: 'online',
    label: 'Hanya Transaksi Online',
    description: 'Mereset pesanan online beserta ulasan terkait dan dampaknya pada laporan dan dashboard.',
  },
  {
    value: 'reviews_only',
    label: 'Hanya Ulasan & Rating Pelanggan',
    description: 'Mereset daftar notifikasi rating dan ulasan pelanggan tanpa menghapus data transaksi.',
  },
]

function scopeLabel(scope: ResetScope) {
  const match = SCOPE_OPTIONS.find((item) => item.value === scope)
  return match ? match.label : scope
}

function dateLabel(value: string) {
  return new Date(value).toLocaleString('id-ID', {
    dateStyle: 'medium',
    timeStyle: 'short',
  })
}

function summarizeCounts(counts: TrashCounts | null) {
  if (!counts) return 'Arsip data'
  const parts: string[] = []
  const orders = Number(counts.orders || 0)
  const reviews = Number(counts.order_reviews || 0)
  const movements = Number(counts.stock_movements || 0)
  if (orders > 0) parts.push(`${orders.toLocaleString('id-ID')} transaksi`)
  if (reviews > 0) parts.push(`${reviews.toLocaleString('id-ID')} ulasan`)
  if (movements > 0) parts.push(`${movements.toLocaleString('id-ID')} riwayat stok`)
  return parts.length > 0 ? parts.join(' · ') : '0 baris'
}

export default function AdminResetTrashSection({ canManage }: Props) {
  const [scope, setScope] = useState<ResetScope>('all')
  const [includeStockMovements, setIncludeStockMovements] = useState(false)
  const [note, setNote] = useState('')
  const [resetting, setResetting] = useState(false)

  const [trashItems, setTrashItems] = useState<TrashBatch[]>([])
  const [loadingTrash, setLoadingTrash] = useState(true)
  const [trashError, setTrashError] = useState('')
  const [migrationMissing, setMigrationMissing] = useState(false)
  const [actionNotice, setActionNotice] = useState<{ kind: 'success' | 'error' | 'info'; text: string } | null>(null)
  const [busyBatchId, setBusyBatchId] = useState<string | null>(null)
  const [expandedBatchId, setExpandedBatchId] = useState<string | null>(null)

  const loadTrash = useCallback(async () => {
    setLoadingTrash(true)
    setTrashError('')
    try {
      const { data, error } = await supabase
        .from('admin_trash_batches')
        .select('id, scope, include_stock_movements, note, counts, created_at, restored_at')
        .is('restored_at', null)
        .order('created_at', { ascending: false })
        .limit(50)

      if (error) {
        const missing = error.code === '42P01'
          || error.code === 'PGRST205'
          || error.message.toLowerCase().includes('admin_trash_batches')
        setMigrationMissing(missing)
        setTrashItems([])
        if (!missing) {
          setTrashError(`Menu sampah belum dapat dimuat: ${error.message}`)
        }
        return
      }

      setMigrationMissing(false)
      setTrashItems((data ?? []) as TrashBatch[])
    } catch (error) {
      console.error('Gagal memuat menu sampah:', error)
      setTrashError('Menu sampah belum dapat dimuat. Periksa koneksi lalu coba lagi.')
    } finally {
      setLoadingTrash(false)
    }
  }, [])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadTrash()
    }, 0)
    return () => window.clearTimeout(timer)
  }, [loadTrash])

  async function handleResetData() {
    if (!canManage) return

    const selectedOption = SCOPE_OPTIONS.find((item) => item.value === scope)
    const willResetMovements = scope !== 'reviews_only' && includeStockMovements

    const confirmed = await showAppConfirm({
      title: 'Reset data dan pindahkan ke Sampah?',
      description: 'Data yang dipilih akan dikosongkan dari Dashboard, Laporan, dan menu Transaksi, lalu disimpan sementara di menu Sampah agar bisa dipulihkan kapan saja. Data Produk, Kategori, Foto, dan angka Stok saat ini TIDAK ikut di-reset.',
      details: [
        `Cakupan: ${selectedOption?.label ?? scope}`,
        `Riwayat pergerakan stok: ${willResetMovements ? 'Ikut dipindahkan ke Sampah' : 'Tetap dipertahankan'}`,
        ...(note.trim() ? [`Catatan: ${note.trim()}`] : []),
      ],
      tone: 'warning',
      icon: 'archive',
      confirmLabel: 'Ya, Reset & Masuk Sampah',
      cancelLabel: 'Batal',
    })
    if (!confirmed) return

    setResetting(true)
    setActionNotice(null)
    try {
      const { data, error } = await supabase.rpc('admin_reset_sales_data', {
        p_scope: scope,
        p_include_stock_movements: willResetMovements,
        p_note: note.trim() || null,
      })

      if (error) {
        const missingFn = error.code === '42883'
          || error.code === 'PGRST202'
          || error.message.toLowerCase().includes('admin_reset_sales_data')
        if (missingFn) {
          setMigrationMissing(true)
          throw new Error('SQL migrasi reset & sampah belum dijalankan di Supabase SQL Editor.')
        }
        throw new Error(error.message)
      }

      const result = (data ?? {}) as ResetRpcResponse
      if (result.empty) {
        setActionNotice({
          kind: 'info',
          text: result.message || 'Tidak ada data pada cakupan yang dipilih untuk di-reset.',
        })
      } else {
        setNote('')
        setActionNotice({
          kind: 'success',
          text: `${result.message || 'Data berhasil di-reset.'} (${summarizeCounts(result.counts ?? null)} dipindahkan ke Menu Sampah).`,
        })
        await loadTrash()
      }
    } catch (error) {
      console.error('Reset data gagal:', error)
      setActionNotice({
        kind: 'error',
        text: error instanceof Error ? `Reset gagal: ${error.message}` : 'Reset data gagal dilakukan.',
      })
    } finally {
      setResetting(false)
    }
  }

  async function handleRestoreBatch(batch: TrashBatch) {
    if (!canManage) return

    const confirmed = await showAppConfirm({
      title: 'Pulihkan data dari Sampah?',
      description: 'Seluruh data transaksi, laporan, dan ulasan pada arsip ini akan dikembalikan ke database seperti semula. Jumlah stok produk saat ini tidak akan diubah.',
      details: [
        `Cakupan: ${scopeLabel(batch.scope)}`,
        `Isi arsip: ${summarizeCounts(batch.counts)}`,
        `Waktu reset: ${dateLabel(batch.created_at)}`,
      ],
      tone: 'success',
      icon: 'restore',
      confirmLabel: 'Pulihkan Sekarang',
      cancelLabel: 'Batal',
    })
    if (!confirmed) return

    setBusyBatchId(batch.id)
    setActionNotice(null)
    try {
      const { data, error } = await supabase.rpc('admin_restore_trash_batch', {
        p_batch_id: batch.id,
      })
      if (error) throw new Error(error.message)

      const result = (data ?? {}) as RestoreRpcResponse
      const restoredCount = Number(result.orders_restored || 0)
      const reviewsRestored = Number(result.order_reviews_restored || 0)
      const movementsRestored = Number(result.stock_movements_restored || 0)
      const summaryParts = [
        restoredCount > 0 ? `${restoredCount} transaksi` : null,
        reviewsRestored > 0 ? `${reviewsRestored} ulasan` : null,
        movementsRestored > 0 ? `${movementsRestored} riwayat stok` : null,
      ].filter(Boolean)

      setActionNotice({
        kind: 'success',
        text: summaryParts.length > 0
          ? `Data berhasil dipulihkan (${summaryParts.join(', ')}). Periksa Dashboard, Laporan, dan Transaksi.`
          : result.message || 'Arsip berhasil dipulihkan dari Menu Sampah.',
      })
      if (expandedBatchId === batch.id) setExpandedBatchId(null)
      await loadTrash()
    } catch (error) {
      console.error('Gagal memulihkan batch sampah:', error)
      setActionNotice({
        kind: 'error',
        text: error instanceof Error ? `Pemulihan gagal: ${error.message}` : 'Gagal memulihkan data dari sampah.',
      })
    } finally {
      setBusyBatchId(null)
    }
  }

  async function handleDeletePermanent(batch: TrashBatch) {
    if (!canManage) return

    const confirmed = await showAppConfirm({
      title: 'Hapus arsip sampah secara permanen?',
      description: 'Tindakan ini TIDAK DAPAT dibatalkan. Data transaksi dan laporan di dalam arsip sampah ini akan hilang selamanya dari database (data produk & stok tetap aman).',
      details: [
        `Cakupan: ${scopeLabel(batch.scope)}`,
        `Isi arsip: ${summarizeCounts(batch.counts)}`,
        `Waktu reset: ${dateLabel(batch.created_at)}`,
      ],
      tone: 'danger',
      icon: 'trash',
      confirmLabel: 'Hapus Permanen',
      cancelLabel: 'Batal',
    })
    if (!confirmed) return

    setBusyBatchId(batch.id)
    setActionNotice(null)
    try {
      const { error } = await supabase.rpc('admin_delete_trash_batch', {
        p_batch_id: batch.id,
      })
      if (error) throw new Error(error.message)

      setActionNotice({
        kind: 'success',
        text: 'Arsip sampah berhasil dihapus permanen dari database.',
      })
      if (expandedBatchId === batch.id) setExpandedBatchId(null)
      await loadTrash()
    } catch (error) {
      console.error('Gagal menghapus permanen arsip sampah:', error)
      setActionNotice({
        kind: 'error',
        text: error instanceof Error ? `Hapus permanen gagal: ${error.message}` : 'Gagal menghapus arsip sampah.',
      })
    } finally {
      setBusyBatchId(null)
    }
  }

  const selectedOption = SCOPE_OPTIONS.find((item) => item.value === scope)

  return (
    <div className="admin-reset-trash-grid">
      <section className="admin-settings-card">
        <p className="admin-eyebrow">RESET DATA PENJUALAN</p>
        <h2>Reset Laporan &amp; Transaksi</h2>
        <p className="admin-settings-description">
          Kosongkan data laporan, dashboard, transaksi online, transaksi offline, atau ulasan pelanggan tanpa menghapus data produk, foto, maupun jumlah stok saat ini. Data yang di-reset dipindahkan ke <strong>Menu Sampah</strong> agar tetap bisa dipulihkan.
        </p>

        {migrationMissing && (
          <div className="admin-settings-notice" role="status">
            Fitur ini memerlukan SQL migrasi <code>supabase/migrations/20261215_admin_reset_and_trash.sql</code> dijalankan sekali di Supabase SQL Editor.
          </div>
        )}

        {actionNotice && (
          <div className={`admin-settings-notice ${actionNotice.kind}`} role={actionNotice.kind === 'error' ? 'alert' : 'status'}>
            {actionNotice.text}
          </div>
        )}

        <div className="admin-reset-form">
          <label className="admin-settings-field">
            Pilih data yang ingin di-reset
            <select
              value={scope}
              onChange={(event) => setScope(event.target.value as ResetScope)}
              disabled={resetting || !canManage}
              className="admin-reset-select"
            >
              {SCOPE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            {selectedOption && (
              <small className="admin-settings-field-help">{selectedOption.description}</small>
            )}
          </label>

          {scope !== 'reviews_only' && (
            <div className="admin-switch-field">
              <ToggleSwitch
                label="Ikut reset Riwayat Pergerakan Stok"
                description="Hanya membersihkan catatan log keluar/masuk stok. Angka stok produk & varian saat ini tetap aman dan tidak berubah."
                checked={includeStockMovements}
                onChange={setIncludeStockMovements}
                disabled={resetting || !canManage}
              />
            </div>
          )}

          <label className="admin-settings-field">
            Catatan arsip sampah (opsional)
            <input
              type="text"
              value={note}
              onChange={(event) => setNote(event.target.value)}
              maxLength={300}
              placeholder="Contoh: Reset data uji coba sebelum buka toko"
              disabled={resetting || !canManage}
            />
          </label>

          <ul className="admin-settings-checklist">
            <li><span aria-hidden="true">✓</span><span>Produk, kategori, motif/varian, ukuran, foto, dan jumlah stok saat ini <strong>tidak ikut di-reset</strong>.</span></li>
            <li><span aria-hidden="true">✓</span><span>Data yang di-reset langsung hilang dari Dashboard, Laporan, dan Transaksi, namun tersimpan aman di <strong>Menu Sampah</strong>.</span></li>
          </ul>

          <div className="admin-settings-actions">
            <button
              type="button"
              className="admin-outline-button admin-settings-danger"
              onClick={() => void handleResetData()}
              disabled={resetting || !canManage}
            >
              {resetting ? 'Memindahkan ke Sampah...' : 'Reset Data & Pindahkan ke Sampah'}
            </button>
          </div>
        </div>
      </section>

      <section className="admin-settings-card">
        <div className="admin-section-heading">
          <div>
            <p className="admin-eyebrow">MENU SAMPAH</p>
            <h2>Pulihkan Data Ter-reset</h2>
          </div>
          <button
            type="button"
            className="admin-outline-button"
            onClick={() => void loadTrash()}
            disabled={loadingTrash || busyBatchId !== null}
          >
            {loadingTrash ? 'Memuat...' : 'Muat ulang'}
          </button>
        </div>

        <p className="admin-settings-description">
          Data laporan dan transaksi yang pernah di-reset tersimpan di sini. Tekan <strong>Lihat Detail</strong> untuk memeriksa isi arsip, memulihkannya kembali ke database, atau menghapusnya secara permanen.
        </p>

        {trashError && (
          <div className="admin-settings-notice error" role="alert">
            {trashError}
          </div>
        )}

        {loadingTrash ? (
          <p className="admin-empty-note">Memuat daftar sampah...</p>
        ) : migrationMissing ? (
          <p className="admin-empty-note">
            Jalankan file SQL migrasi di Supabase SQL Editor terlebih dahulu untuk mengaktifkan Menu Sampah.
          </p>
        ) : trashItems.length === 0 ? (
          <div className="admin-empty-state">
            <h3>Menu sampah masih kosong.</h3>
            <p>Data transaksi atau laporan yang kamu reset akan muncul di sini dan dapat dipulihkan kapan saja.</p>
          </div>
        ) : (
          <div className="admin-expand-list">
            {trashItems.map((batch) => {
              const isExpanded = expandedBatchId === batch.id
              const isBusy = busyBatchId === batch.id
              const counts = batch.counts ?? {}

              return (
                <article
                  key={batch.id}
                  className={`admin-expand-item ${isExpanded ? 'is-open' : ''}`}
                >
                  <div className="admin-expand-summary">
                    <div className="admin-expand-summary-main">
                      <div className="admin-expand-primary">
                        <div className="admin-expand-title-row">
                          <span className="admin-expand-title">{scopeLabel(batch.scope)}</span>
                          <span className="admin-expand-pill pending">Di Sampah</span>
                        </div>
                        <span className="admin-expand-subtitle">
                          Di-reset {dateLabel(batch.created_at)}
                          {batch.note ? ` · ${batch.note}` : ''}
                        </span>
                      </div>
                      <div className="admin-expand-meta">
                        <span className="admin-expand-price">{summarizeCounts(batch.counts)}</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="admin-expand-toggle"
                      aria-expanded={isExpanded}
                      aria-controls={`trash-batch-detail-${batch.id}`}
                      onClick={() => setExpandedBatchId((current) => (current === batch.id ? null : batch.id))}
                    >
                      <span>{isExpanded ? 'Tutup Detail' : 'Lihat Detail'}</span>
                      <svg className="admin-expand-chevron" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M5 7.5L10 12.5L15 7.5" />
                      </svg>
                    </button>
                  </div>

                  <div
                    id={`trash-batch-detail-${batch.id}`}
                    className={`admin-expand-panel ${isExpanded ? 'is-open' : ''}`}
                    aria-hidden={!isExpanded}
                  >
                    <div className="admin-expand-panel-inner">
                      <div className="admin-expand-body">
                        <div className="admin-expand-detail-grid">
                          <div className="admin-expand-detail-field">
                            <span>Waktu reset</span>
                            <strong>{dateLabel(batch.created_at)}</strong>
                          </div>
                          <div className="admin-expand-detail-field">
                            <span>Transaksi / Pesanan</span>
                            <strong>{Number(counts.orders || 0).toLocaleString('id-ID')} baris</strong>
                          </div>
                          <div className="admin-expand-detail-field">
                            <span>Item Pesanan</span>
                            <strong>{Number(counts.order_items || 0).toLocaleString('id-ID')} baris</strong>
                          </div>
                          <div className="admin-expand-detail-field">
                            <span>Catatan Pembayaran</span>
                            <strong>{Number(counts.payments || 0).toLocaleString('id-ID')} baris</strong>
                          </div>
                          <div className="admin-expand-detail-field">
                            <span>Ulasan Pelanggan</span>
                            <strong>{Number(counts.order_reviews || 0).toLocaleString('id-ID')} baris</strong>
                          </div>
                          <div className="admin-expand-detail-field">
                            <span>Riwayat Pergerakan Stok</span>
                            <strong>{Number(counts.stock_movements || 0).toLocaleString('id-ID')} baris</strong>
                          </div>
                          {batch.note && (
                            <div className="admin-expand-detail-field is-full">
                              <span>Catatan reset</span>
                              <strong>{batch.note}</strong>
                            </div>
                          )}
                        </div>

                        <div className="admin-expand-actions">
                          <button
                            type="button"
                            className="admin-action-button"
                            onClick={() => void handleRestoreBatch(batch)}
                            disabled={isBusy || busyBatchId !== null || !canManage}
                          >
                            {isBusy ? 'Memproses...' : 'Pulihkan Data'}
                          </button>
                          <button
                            type="button"
                            className="admin-outline-button admin-settings-danger"
                            onClick={() => void handleDeletePermanent(batch)}
                            disabled={isBusy || busyBatchId !== null || !canManage}
                          >
                            Hapus Permanen
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                </article>
              )
            })}
          </div>
        )}
      </section>
    </div>
  )
}
