import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../../lib/supabaseClient'
import {
  DEFAULT_PUBLIC_BUSINESS_PROFILE,
  type PublicBusinessProfile,
} from '../../lib/storeSettings'
import AdminSidebar from './AdminSidebar'
import './Admin.css'
import './AdminSettings.css'
import AdminBestSellerSettings from './AdminBestSellerSettings'
import AdminResetTrashSection from './AdminResetTrashSection'
import '../../BestSeller.css'
import { showAppConfirm } from '../../lib/showAppConfirm'

type BackupTableName = 'orders' | 'order_items' | 'payments' | 'stock_movements' | 'order_status_history'
type BackupTables = Record<BackupTableName, Record<string, unknown>[]>

type Feedback = { kind: 'success' | 'error' | 'info'; text: string } | null

const BACKUP_TABLES: BackupTableName[] = [
  'orders',
  'order_items',
  'payments',
  'stock_movements',
  'order_status_history',
]
const BACKUP_FORMAT = 'ononan-batik-sales-backup'
const BACKUP_VERSION = 1
const MAX_BACKUP_FILE_BYTES = 20 * 1024 * 1024
const PAGE_SIZE = 500

function timestampForFile() {
  const now = new Date()
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`
}

function downloadFile(filename: string, contents: BlobPart, type: string) {
  const blob = new Blob([contents], { type })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  URL.revokeObjectURL(url)
}

async function fetchAllRows(tableName: BackupTableName): Promise<Record<string, unknown>[]> {
  const rows: Record<string, unknown>[] = []
  let offset = 0

  while (true) {
    const { data, error } = await supabase
      .from(tableName)
      .select('*')
      .order('created_at', { ascending: true })
      .range(offset, offset + PAGE_SIZE - 1)

    if (error) throw new Error(`Gagal membaca ${tableName}: ${error.message}`)
    const page = (data ?? []) as unknown as Record<string, unknown>[]
    rows.push(...page)
    if (page.length < PAGE_SIZE) break
    offset += PAGE_SIZE
    if (rows.length > 250_000) {
      throw new Error(`Data ${tableName} melebihi batas aman ekspor 250.000 baris.`)
    }
  }

  return rows
}

function escapeCsv(value: unknown) {
  let text = value == null ? '' : typeof value === 'object' ? JSON.stringify(value) : String(value)
  // Hindari sel yang diawali karakter rumus Excel/LibreOffice.
  if (/^[\s]*[=+@]/.test(text) || /^[\s]*-[^0-9]/.test(text)) text = `'${text}`
  return `"${text.replace(/"/g, '""')}"`
}

function validateBackup(value: unknown): value is { format: string; version: number; tables: BackupTables } {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const backup = value as Record<string, unknown>
  if (backup.format !== BACKUP_FORMAT || backup.version !== BACKUP_VERSION) return false
  if (!backup.tables || typeof backup.tables !== 'object' || Array.isArray(backup.tables)) return false
  const tables = backup.tables as Record<string, unknown>
  return BACKUP_TABLES.every((table) => Array.isArray(tables[table]))
}

export default function AdminSettingsPage() {
  const navigate = useNavigate()
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const [checking, setChecking] = useState(true)
  const [userId, setUserId] = useState('')
  const [role, setRole] = useState('')
  const [loadingSettings, setLoadingSettings] = useState(true)
  const [savingSettings, setSavingSettings] = useState(false)
  const [profile, setProfile] = useState<PublicBusinessProfile>(DEFAULT_PUBLIC_BUSINESS_PROFILE)
  const [feedback, setFeedback] = useState<Feedback>(null)
  const [exportingJson, setExportingJson] = useState(false)
  const [exportingCsv, setExportingCsv] = useState(false)
  const [backupFile, setBackupFile] = useState<File | null>(null)
  const [restoring, setRestoring] = useState(false)
  const [sessionBackupAt, setSessionBackupAt] = useState('')

  useEffect(() => {
    let active = true

    async function loadPage() {
      try {
        const { data: { session }, error: sessionError } = await supabase.auth.getSession()
        if (!active) return
        if (sessionError || !session) {
          navigate('/admin/login', { replace: true })
          return
        }

        const { data: admin, error: adminError } = await supabase
          .from('admin_profiles')
          .select('role, is_active')
          .eq('user_id', session.user.id)
          .maybeSingle()

        if (!active) return
        if (adminError || !admin || !admin.is_active || !['owner', 'admin'].includes(admin.role)) {
          await supabase.auth.signOut()
          if (active) navigate('/admin/login', { replace: true })
          return
        }

        setUserId(session.user.id)
        setRole(admin.role)
        setChecking(false)

        const { data: saved, error: settingsError } = await supabase
          .from('store_settings')
          .select('setting_value')
          .eq('setting_key', 'public_business_profile')
          .maybeSingle()

        if (!active) return
        if (settingsError) {
          setFeedback({ kind: 'error', text: `Pengaturan gagal dimuat: ${settingsError.message}` })
        } else if (saved?.setting_value && typeof saved.setting_value === 'object' && !Array.isArray(saved.setting_value)) {
          const savedProfile = saved.setting_value as Partial<PublicBusinessProfile>
          const nextProfile: PublicBusinessProfile = {
            ...DEFAULT_PUBLIC_BUSINESS_PROFILE,
            ...savedProfile,
          }
          if (!savedProfile.open_time && typeof savedProfile.operating_hours === 'string') {
            const hoursMatch = savedProfile.operating_hours.match(/(\d{1,2}[.:]\d{2})\s*[–-]\s*(\d{1,2}[.:]\d{2})/)
            if (hoursMatch) {
              nextProfile.open_time = hoursMatch[1].replace('.', ':').padStart(5, '0')
              nextProfile.close_time = hoursMatch[2].replace('.', ':').padStart(5, '0')
            }
          }
          setProfile(nextProfile)
        }
      } catch (error) {
        console.error('Gagal memuat halaman Pengaturan:', error)
        if (active) setFeedback({ kind: 'error', text: 'Halaman pengaturan gagal dimuat. Muat ulang halaman.' })
      } finally {
        if (active) {
          setChecking(false)
          setLoadingSettings(false)
        }
      }
    }

    void loadPage()
    return () => { active = false }
  }, [navigate])

  function updateProfile(field: Exclude<keyof PublicBusinessProfile, 'national_holidays_open'>, value: string) {
    setProfile((current) => ({ ...current, [field]: value }))
  }

  async function handleSaveSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!userId) return
    setSavingSettings(true)
    setFeedback(null)

    const values: PublicBusinessProfile = {
      address: profile.address.trim(),
      google_maps_url: profile.google_maps_url.trim(),
      operating_hours: `Senin–Sabtu, ${profile.open_time.replace(':', '.')}–${profile.close_time.replace(':', '.')} WIB`,
      open_time: profile.open_time,
      close_time: profile.close_time,
      closed_day: 'Minggu',
      national_holidays_open: true,
      instagram_handle: profile.instagram_handle.trim(),
      instagram_url: profile.instagram_url.trim(),
      facebook_name: profile.facebook_name.trim(),
      facebook_url: profile.facebook_url.trim(),
      whatsapp_display: profile.whatsapp_display.trim(),
      whatsapp_number: profile.whatsapp_number.replace(/[^0-9]/g, ''),
    }

    const validPublicUrls = [values.instagram_url, values.facebook_url].every((url) => {
      if (!url) return true
      try {
        const parsed = new URL(url)
        return parsed.protocol === 'https:' || parsed.protocol === 'http:'
      } catch {
        return false
      }
    })

    const validGoogleMapsUrl = (() => {
      if (!values.google_maps_url) return true
      try {
        const parsed = new URL(values.google_maps_url)
        const host = parsed.hostname.toLowerCase()
        const isGoogleMapsHost = host === 'maps.app.goo.gl'
          || host === 'goo.gl'
          || /^([a-z0-9-]+\.)*google\.(com|co\.[a-z]{2}|[a-z]{2,3})$/.test(host)
        return parsed.protocol === 'https:' && isGoogleMapsHost
      } catch {
        return false
      }
    })()

    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(values.open_time)
      || !/^([01]\d|2[0-3]):[0-5]\d$/.test(values.close_time)
      || values.open_time >= values.close_time) {
      setFeedback({ kind: 'error', text: 'Jam buka dan jam tutup tidak valid. Jam tutup harus lebih akhir daripada jam buka.' })
      setSavingSettings(false)
      return
    }

    if (!validPublicUrls) {
      setFeedback({ kind: 'error', text: 'Tautan media sosial harus berupa alamat URL lengkap yang dimulai dengan https:// atau http://.' })
      setSavingSettings(false)
      return
    }
    if (!validGoogleMapsUrl) {
      setFeedback({ kind: 'error', text: 'Tautan lokasi harus berupa tautan Google Maps yang diawali https://, misalnya https://maps.app.goo.gl/… atau https://www.google.com/maps/… .' })
      setSavingSettings(false)
      return
    }

    try {
      const { error } = await supabase.from('store_settings').upsert({
        setting_key: 'public_business_profile',
        setting_value: values,
        is_public: true,
        updated_by: userId,
        updated_at: new Date().toISOString(),
      }, { onConflict: 'setting_key' })

      if (error) throw new Error(error.message)
      setProfile(values)
      setFeedback({ kind: 'success', text: 'Pengaturan toko berhasil disimpan. Muat ulang halaman pelanggan agar alamat, tautan Google Maps, jam, dan kontak terbaru tampil.' })
    } catch (error) {
      console.error('Pengaturan toko gagal disimpan:', error)
      setFeedback({ kind: 'error', text: error instanceof Error ? `Pengaturan gagal disimpan: ${error.message}` : 'Pengaturan gagal disimpan.' })
    } finally {
      setSavingSettings(false)
    }
  }

  async function handleExportJson() {
    setExportingJson(true)
    setFeedback(null)
    try {
      const entries = await Promise.all(BACKUP_TABLES.map(async (table) => [table, await fetchAllRows(table)] as const))
      const tables = Object.fromEntries(entries) as BackupTables
      const rowCount = BACKUP_TABLES.reduce((total, table) => total + tables[table].length, 0)
      const backup = {
        format: BACKUP_FORMAT,
        version: BACKUP_VERSION,
        project: 'Ononan Batik',
        exported_at: new Date().toISOString(),
        exported_by_role: role,
        row_count: rowCount,
        tables,
      }
      downloadFile(`ononan-batik-sales-backup-${timestampForFile()}.json`, JSON.stringify(backup, null, 2), 'application/json;charset=utf-8')
      const backupTime = new Date().toLocaleString('id-ID')
      setSessionBackupAt(backupTime)
      setFeedback({ kind: 'success', text: `Backup JSON berhasil dibuat. Total ${rowCount.toLocaleString('id-ID')} baris dari lima tabel riwayat penjualan.` })
    } catch (error) {
      console.error('Ekspor backup JSON gagal:', error)
      setFeedback({ kind: 'error', text: error instanceof Error ? error.message : 'Backup gagal dibuat. Periksa koneksi dan izin admin.' })
    } finally {
      setExportingJson(false)
    }
  }

  async function handleExportCsv() {
    setExportingCsv(true)
    setFeedback(null)
    try {
      const [orders, items] = await Promise.all([
        fetchAllRows('orders'),
        fetchAllRows('order_items'),
      ])
      const itemsByOrder = new Map<string, Record<string, unknown>[]>()
      for (const item of items) {
        const id = String(item.order_id ?? '')
        const list = itemsByOrder.get(id) ?? []
        list.push(item)
        itemsByOrder.set(id, list)
      }
      const header = [
        'Nomor Pesanan', 'Tanggal', 'Saluran', 'Nama Pelanggan', 'Nomor Telepon',
        'Status Pembayaran', 'Status Pesanan', 'Subtotal', 'Ongkos Kirim', 'Total',
        'Dikecualikan dari Laporan', 'Rincian Item',
      ]
      const rows = orders.map((order) => {
        const orderItems = itemsByOrder.get(String(order.id ?? '')) ?? []
        const itemSummary = orderItems.map((item) => `${String(item.product_name_snapshot ?? 'Produk')} / ${String(item.variant_name_snapshot ?? 'Varian')} x ${String(item.quantity ?? 0)}`).join(' | ')
        return [
          order.order_number, order.created_at, order.channel, order.customer_name, order.customer_phone,
          order.payment_status, order.fulfillment_status, order.subtotal, order.shipping_cost, order.total_amount,
          order.exclude_from_reports, itemSummary,
        ]
      })
      const csv = '\uFEFF' + [header, ...rows].map((row) => row.map(escapeCsv).join(',')).join('\r\n')
      downloadFile(`ononan-batik-riwayat-penjualan-${timestampForFile()}.csv`, csv, 'text/csv;charset=utf-8')
      setFeedback({ kind: 'success', text: `CSV berhasil dibuat untuk ${orders.length.toLocaleString('id-ID')} pesanan, termasuk status pembayaran dan rincian item.` })
    } catch (error) {
      console.error('Ekspor CSV gagal:', error)
      setFeedback({ kind: 'error', text: error instanceof Error ? error.message : 'CSV gagal dibuat. Periksa koneksi dan izin admin.' })
    } finally {
      setExportingCsv(false)
    }
  }

  function handleBackupFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] ?? null
    setFeedback(null)
    if (!file) {
      setBackupFile(null)
      return
    }
    if (file.size > MAX_BACKUP_FILE_BYTES) {
      setBackupFile(null)
      event.target.value = ''
      setFeedback({ kind: 'error', text: 'Ukuran file backup maksimal 20 MB. Untuk data besar, gunakan prosedur backup database dari Supabase.' })
      return
    }
    if (!file.name.toLowerCase().endsWith('.json')) {
      setBackupFile(null)
      event.target.value = ''
      setFeedback({ kind: 'error', text: 'Pilih file backup JSON yang dibuat dari menu Pengaturan Ononan Batik.' })
      return
    }
    setBackupFile(file)
  }

  async function handleRestoreBackup() {
    if (!backupFile) {
      setFeedback({ kind: 'error', text: 'Pilih file backup JSON terlebih dahulu.' })
      return
    }
    if (!['owner', 'admin'].includes(role)) {
      setFeedback({ kind: 'error', text: 'Pemulihan hanya dapat dilakukan oleh akun admin yang masih aktif.' })
      return
    }

    setRestoring(true)
    setFeedback(null)
    try {
      const parsed: unknown = JSON.parse(await backupFile.text())
      if (!validateBackup(parsed)) {
        throw new Error('Format backup tidak dikenali. Gunakan JSON yang dibuat melalui Pengaturan Ononan Batik.')
      }

      const rowCount = BACKUP_TABLES.reduce((total, table) => total + parsed.tables[table].length, 0)
      const backupMetadata = parsed as { exported_at?: unknown }
const exportedAt =
  typeof backupMetadata.exported_at === 'string'
    ? backupMetadata.exported_at
    : 'waktu tidak tercatat'
      const confirmed = await showAppConfirm({
        title: 'Pulihkan backup penjualan?',
        description: 'Pemulihan hanya menambahkan catatan yang belum ada berdasarkan ID. Data yang sudah ada tidak ditimpa dan tidak dihapus. Jumlah stok saat ini tidak diubah.',
        details: [
          `Jumlah catatan: ${rowCount.toLocaleString('id-ID')}`,
          `Waktu backup: ${exportedAt}`,
        ],
        tone: 'warning',
        icon: 'restore',
        confirmLabel: 'Pulihkan data',
        cancelLabel: 'Batal',
      })
      if (!confirmed) return

      const { data, error } = await supabase.rpc('admin_restore_sales_backup', { p_backup: parsed as unknown as never })
      if (error) throw new Error(error.message)
      setBackupFile(null)
      if (fileInputRef.current) fileInputRef.current.value = ''
      setFeedback({ kind: 'success', text: `Pemulihan selesai. Respons database: ${JSON.stringify(data)}. Periksa halaman Laporan dan Transaksi setelah proses ini.` })
    } catch (error) {
      console.error('Pemulihan backup gagal:', error)
      setFeedback({ kind: 'error', text: error instanceof Error ? `Pemulihan gagal: ${error.message}` : 'Pemulihan backup gagal.' })
    } finally {
      setRestoring(false)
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

  if (checking) {
    return <main className="admin-loading"><p>Memeriksa akses admin...</p></main>
  }

  return (
    <main className="admin-shell">
      <AdminSidebar activeItem="settings" onLogout={handleLogout} />
      <section className="admin-main">
        <header className="admin-topbar">
          <div>
            <p className="admin-eyebrow">KONFIGURASI TOKO</p>
            <h1>Pengaturan</h1>
          </div>
          <div className="admin-user">
            <div className="admin-user-avatar">A</div>
            <div><strong>Admin Ononan Batik</strong><span>Akses admin aktif</span></div>
          </div>
        </header>

        <p className="admin-settings-intro">Atur informasi publik toko dan kelola salinan cadangan riwayat penjualan. Simpan backup secara berkala di lokasi aman yang terpisah dari laptop.</p>

        {feedback && <div className={`admin-settings-notice ${feedback.kind}`} role={feedback.kind === 'error' ? 'alert' : 'status'}>{feedback.text}</div>}

        <div className="admin-settings-grid" style={{ marginTop: 22 }}>
          <div className="admin-settings-column">
            <AdminBestSellerSettings userId={userId} />
            <section className="admin-settings-card">
              <p className="admin-eyebrow">INFORMASI PUBLIK</p>
              <h2>Profil dan kontak toko</h2>
              <p className="admin-settings-description">Informasi ini digunakan pada halaman Profil dan footer website pelanggan. Setelah disimpan, muat ulang tab website pelanggan agar perubahan terlihat.</p>

              {loadingSettings ? <p>Memuat pengaturan toko...</p> : (
                <form onSubmit={handleSaveSettings}>
                  <div className="admin-settings-form-grid">
                    <label className="admin-settings-field full-width">Alamat toko
                      <textarea value={profile.address} onChange={(event) => updateProfile('address', event.target.value)} maxLength={500} required />
                    </label>
                    <label className="admin-settings-field full-width">Tautan Google Maps / share lokasi
                      <input type="url" value={profile.google_maps_url} onChange={(event) => updateProfile('google_maps_url', event.target.value)} placeholder="https://maps.app.goo.gl/..." />
                      <small className="admin-settings-field-help">Buka Google Maps, pilih Bagikan, lalu salin tautan lokasi Ononan Batik ke sini. Tautan ini akan dipakai pada kartu peta di halaman Profil pelanggan.</small>
                    </label>
                    <div className="admin-settings-field full-width admin-operating-hours-settings">
                      <span>Hari operasional</span>
                      <div className="admin-operating-hours-days">
                        <strong>Senin – Sabtu</strong>
                        <span>Minggu: Tutup</span>
                      </div>
                      <small className="admin-settings-field-help">Toko tutup setiap hari Minggu. Pada hari libur nasional atau tanggal merah, toko tetap buka mengikuti jam operasional yang ditentukan.</small>
                    </div>
                    <label className="admin-settings-field">Jam buka
                      <input type="time" value={profile.open_time} onChange={(event) => updateProfile('open_time', event.target.value)} required />
                    </label>
                    <label className="admin-settings-field">Jam tutup
                      <input type="time" value={profile.close_time} onChange={(event) => updateProfile('close_time', event.target.value)} required />
                    </label>
                    <div className="admin-settings-field full-width">
                      <span>Informasi untuk pelanggan</span>
                      <div className="admin-operating-hours-note">Pesanan yang tercatat di luar jam operasional akan dikonfirmasi pada saat jam operasional dibuka.</div>
                    </div>
                    <label className="admin-settings-field">Nama Instagram
                      <input value={profile.instagram_handle} onChange={(event) => updateProfile('instagram_handle', event.target.value)} maxLength={100} />
                    </label>
                    <label className="admin-settings-field">Tautan Instagram
                      <input type="url" value={profile.instagram_url} onChange={(event) => updateProfile('instagram_url', event.target.value)} placeholder="https://instagram.com/..." />
                    </label>
                    <label className="admin-settings-field">Nama Facebook
                      <input value={profile.facebook_name} onChange={(event) => updateProfile('facebook_name', event.target.value)} maxLength={100} />
                    </label>
                    <label className="admin-settings-field">Tautan Facebook
                      <input type="url" value={profile.facebook_url} onChange={(event) => updateProfile('facebook_url', event.target.value)} placeholder="https://facebook.com/..." />
                    </label>
                    <label className="admin-settings-field">Nomor WhatsApp (tampilan)
                      <input value={profile.whatsapp_display} onChange={(event) => updateProfile('whatsapp_display', event.target.value)} maxLength={40} />
                    </label>
                    <label className="admin-settings-field">Nomor WhatsApp (tautan, angka saja)
                      <input value={profile.whatsapp_number} onChange={(event) => updateProfile('whatsapp_number', event.target.value)} inputMode="numeric" maxLength={20} placeholder="628xxxxxxxxxx" />
                    </label>
                  </div>
                  <div className="admin-settings-actions">
                    <button className="admin-action-button" type="submit" disabled={savingSettings || loadingSettings}>{savingSettings ? 'Menyimpan...' : 'Simpan Pengaturan'}</button>
                  </div>
                </form>
              )}
            </section>

            <section className="admin-settings-card">
              <p className="admin-eyebrow">BACKUP DATA</p>
              <h2>Backup riwayat penjualan</h2>
              <p className="admin-settings-description">Buat cadangan pesanan, detail item, pembayaran, riwayat pergerakan stok, dan riwayat perubahan status. Ekspor mengambil semua halaman data hingga selesai, bukan hanya halaman yang terlihat.</p>
              <div className="admin-settings-actions">
                <button className="admin-action-button" type="button" onClick={() => void handleExportJson()} disabled={exportingJson || exportingCsv}>{exportingJson ? 'Menyiapkan backup...' : 'Unduh Backup JSON'}</button>
                <button className="admin-outline-button" type="button" onClick={() => void handleExportCsv()} disabled={exportingCsv || exportingJson}>{exportingCsv ? 'Menyiapkan CSV...' : 'Unduh CSV untuk Excel'}</button>
              </div>
              {sessionBackupAt && <p className="admin-settings-smallprint">Backup JSON terakhir dibuat pada sesi ini: {sessionBackupAt}. Simpan file tersebut di lokasi terpisah dari komputer ini.</p>}
              <p className="admin-settings-notice">Backup JSON berisi data pelanggan, transaksi, jalur bukti pembayaran, dan token rahasia pelacakan pesanan. Simpan secara privat; jangan unggah ke repositori publik atau bagikan di grup umum. Foto bukti pembayaran tidak disertakan sebagai file, hanya referensi lokasinya.</p>
            </section>
          </div>

          <div className="admin-settings-column">
            <section className="admin-settings-card">
              <p className="admin-eyebrow">PEMULIHAN</p>
              <h2>Pulihkan riwayat penjualan</h2>
              <p className="admin-settings-description">Gunakan backup JSON yang dibuat dari menu ini untuk menambahkan catatan transaksi yang hilang. Pemulihan tidak menghapus atau menimpa catatan yang sudah ada.</p>
              <ul className="admin-settings-checklist">
                <li><span aria-hidden="true">✓</span><span>Data diimpor berdasarkan ID agar file yang sama bisa dipulihkan lagi tanpa menggandakan baris yang sudah ada.</span></li>
                <li><span aria-hidden="true">✓</span><span>Jumlah stok terkini tidak diubah; pemulihan hanya mengembalikan riwayat penjualan dan pergerakan stok.</span></li>
                <li><span aria-hidden="true">!</span><span>Jalankan file SQL migrasi yang disertakan dalam paket pembaruan sekali di Supabase SQL Editor sebelum menggunakan pemulihan.</span></li>
              </ul>
              <input ref={fileInputRef} className="admin-settings-file-input" type="file" accept="application/json,.json" onChange={handleBackupFileChange} disabled={restoring} />
              {backupFile && <p className="admin-settings-smallprint">File dipilih: {backupFile.name} ({(backupFile.size / 1024).toFixed(1)} KB)</p>}
              <div className="admin-settings-actions">
                <button className="admin-outline-button admin-settings-danger" type="button" onClick={() => void handleRestoreBackup()} disabled={!backupFile || restoring || !['owner', 'admin'].includes(role)}>{restoring ? 'Memulihkan...' : 'Pulihkan Backup JSON'}</button>
              </div>
              {!['owner', 'admin'].includes(role) && <p className="admin-settings-smallprint">Hanya akun admin aktif yang dapat memulihkan backup.</p>}
              <p className="admin-settings-smallprint">Batas ukuran file pemulihan di halaman ini: 20 MB. Untuk pemulihan database skala penuh atau file yang lebih besar, gunakan backup resmi Supabase.</p>
            </section>

            <section className="admin-settings-card">
              <p className="admin-eyebrow">CATATAN PEMULIHAN</p>
              <h2>Data yang perlu dipahami</h2>
              <p className="admin-settings-description">Backup riwayat penjualan bukan salinan lengkap seluruh proyek Supabase. Produk, kategori, foto, dan file bukti pembayaran tidak ikut dipulihkan melalui tombol ini.</p>
              <p className="admin-settings-description">Setelah pemulihan selesai, periksa Laporan, Transaksi Online, dan Transaksi Offline. Jika kehilangan menyangkut stok aktual, cocokkan stok dengan inventaris fisik sebelum transaksi berikutnya.</p>
            </section>
          </div>
        </div>

        <AdminResetTrashSection canManage={['owner', 'admin'].includes(role)} />
      </section>
    </main>
  )
}
