import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../../lib/supabaseClient'
import './Admin.css'
import './AdminOnlineOrders.css'
import './AdminExpandDetail.css'
import AdminSidebar from './AdminSidebar'
import SearchIcon from '../../components/SearchIcon'
import AdminEmptySearchState from '../../components/AdminEmptySearchState'
import '../../SearchStyles.css'
import '../../AdminSearchFix.css'
import { showAppConfirm } from '../../lib/showAppConfirm'

type OrderItem = {
  id: string
  order_id: string
  product_name_snapshot: string
  variant_name_snapshot: string | null
  size_name_snapshot: string | null
  sku_snapshot: string | null
  unit_price: number | string
  quantity: number
  line_total: number | string
}

type OnlineOrder = {
  id: string
  order_number: string
  customer_name: string
  customer_phone: string | null
  customer_address: string | null
  notes: string | null
  subtotal: number | string
  shipping_cost: number | string
  total_amount: number | string
  payment_method: string | null
  payment_status: string
  fulfillment_status: string
  created_at: string
  stock_reserved_until: string | null
  stock_released_at: string | null
  shipping_confirmed_at: string | null
  rejection_reason: string | null
  exclude_from_reports: boolean
  items: OrderItem[]
}

function rupiah(value: number | string) {
  return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(Number(value) || 0)
}

function dateLabel(value: string | null) {
  return value ? new Date(value).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' }) : '—'
}

function getOrderState(order: OnlineOrder) {
  if (order.fulfillment_status === 'cancelled' && order.rejection_reason) {
    return { label: 'Pesanan ditolak', tone: 'rejected' }
  }
  if (order.fulfillment_status === 'cancelled') {
    return { label: 'Dibatalkan', tone: 'cancelled' }
  }
  if (order.payment_status === 'paid') {
    return { label: order.fulfillment_status === 'completed' ? 'Pesanan selesai' : order.fulfillment_status === 'shipped' ? 'Barang sedang diantar' : 'Pembayaran dikonfirmasi', tone: 'paid' }
  }
  return { label: 'Menunggu konfirmasi admin', tone: 'pending' }
}

export default function AdminOnlineOrdersPage() {
  const navigate = useNavigate()
  const [orders, setOrders] = useState<OnlineOrder[]>([])
  const [orderSearch, setOrderSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [busyOrder, setBusyOrder] = useState<string | null>(null)
  const [shippingDrafts, setShippingDrafts] = useState<Record<string, string>>({})
  const [rejectionDrafts, setRejectionDrafts] = useState<Record<string, string>>({})
  const [printingOrderId, setPrintingOrderId] = useState<string | null>(null)
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null)

  const loadOrders = useCallback(async () => {
    try {
      const { data: { session }, error: sessionError } = await supabase.auth.getSession()
      if (sessionError || !session) { navigate('/admin/login', { replace: true }); return }
      const { data: profile, error: profileError } = await supabase
        .from('admin_profiles').select('role, is_active').eq('user_id', session.user.id).maybeSingle()
      if (profileError || !profile || !profile.is_active || !['owner', 'admin'].includes(profile.role)) {
        await supabase.auth.signOut()
        navigate('/admin/login', { replace: true })
        return
      }

      // Bersihkan reservasi online yang sudah lewat 24 jam sebelum daftar pesanan dimuat.
      // Fungsi database memeriksa ulang hak akses admin di sisi server.
      const { error: releaseError } = await supabase.rpc('admin_release_expired_online_reservations')
      if (releaseError) {
        throw new Error(`Pembaruan reservasi kedaluwarsa gagal: ${releaseError.message}`)
      }

      const { data: orderRows, error: ordersError } = await supabase
        .from('orders')
        .select('id, order_number, customer_name, customer_phone, customer_address, notes, subtotal, shipping_cost, total_amount, payment_method, payment_status, fulfillment_status, created_at, stock_reserved_until, stock_released_at, shipping_confirmed_at, rejection_reason, exclude_from_reports')
        .eq('channel', 'online')
        .order('created_at', { ascending: false })
        .limit(100)
      if (ordersError) throw ordersError

      const rows = (orderRows ?? []) as Omit<OnlineOrder, 'items'>[]
      if (rows.length === 0) {
        setOrders([])
        return
      }
      const ids = rows.map((order) => order.id)
      const { data: itemRows, error: itemsError } = await supabase
        .from('order_items')
        .select('id, order_id, product_name_snapshot, variant_name_snapshot, size_name_snapshot, sku_snapshot, unit_price, quantity, line_total')
        .in('order_id', ids)
        .order('created_at', { ascending: true })
      if (itemsError) throw itemsError
      const allItems = (itemRows ?? []) as OrderItem[]
      setOrders(rows.map((order) => ({ ...order, items: allItems.filter((item) => item.order_id === order.id) })))
      setShippingDrafts((current) => {
        const next = { ...current }
        rows.forEach((order) => {
          if (next[order.order_number] === undefined) next[order.order_number] = String(Number(order.shipping_cost) || 0)
        })
        return next
      })
    } catch (err) {
      console.error('Gagal memuat pesanan online:', err)
      setError(err instanceof Error ? `Pesanan online belum dapat dimuat: ${err.message}` : 'Pesanan online belum dapat dimuat. Periksa koneksi database dan pastikan SQL pembaruan alur transaksi sudah dijalankan.')
    } finally {
      setLoading(false)
    }
  }, [navigate])

  useEffect(() => {
    // Jadwalkan pemuatan setelah effect selesai agar tidak memicu setState sinkron.
    const timer = window.setTimeout(() => {
      void loadOrders()
    }, 0)
    return () => window.clearTimeout(timer)
  }, [loadOrders, reloadKey])

  function refreshOrders() {
    setLoading(true)
    setError('')
    setReloadKey((key) => key + 1)
  }

  useEffect(() => {
    if (!printingOrderId) return
    const printTimer = window.setTimeout(() => window.print(), 120)
    const clearPrintTarget = () => setPrintingOrderId(null)
    window.addEventListener('afterprint', clearPrintTarget)
    return () => {
      window.clearTimeout(printTimer)
      window.removeEventListener('afterprint', clearPrintTarget)
    }
  }, [printingOrderId])

  async function handleConfirmOrder(event: FormEvent<HTMLFormElement>, order: OnlineOrder) {
    event.preventDefault()
    const rawCost = shippingDrafts[order.order_number] ?? ''
    const cost = Number(rawCost)
    if (rawCost.trim() === '' || !Number.isFinite(cost) || cost < 0 || !Number.isInteger(cost)) {
      setError('Ongkos kirim harus berupa angka rupiah bulat 0 atau lebih.')
      return
    }
    const finalTotal = Number(order.subtotal) + cost
    const confirmed = await showAppConfirm({
      title: `Konfirmasi pesanan ${order.order_number}?`,
      description: 'Tindakan ini menandai pembayaran sebagai LUNAS berdasarkan konfirmasi WhatsApp dan mengubah status menjadi barang sedang diantar. Pastikan pembayaran sudah benar-benar diterima.',
      details: [
        `Produk: ${rupiah(order.subtotal)}`,
        `Ongkos kirim: ${rupiah(cost)}`,
        `Total: ${rupiah(finalTotal)}`,
      ],
      tone: 'success',
      icon: 'truck',
      confirmLabel: 'Konfirmasi pesanan',
      cancelLabel: 'Periksa lagi',
    })
    if (!confirmed) return

    setBusyOrder(order.order_number); setError(''); setMessage('')
    try {
      const { error: rpcError } = await supabase.rpc('admin_confirm_whatsapp_order', {
        p_order_number: order.order_number,
        p_shipping_cost: cost,
      })
      if (rpcError) throw new Error(rpcError.message)
      setMessage(`Pesanan ${order.order_number} dikonfirmasi. Pembayaran, ongkir, dan total akhir sudah tercatat.`)
      refreshOrders()
    } catch (err) {
      console.error('Konfirmasi pesanan melalui WhatsApp gagal:', err)
      setError(err instanceof Error ? `Konfirmasi gagal: ${err.message}` : 'Konfirmasi gagal. Muat ulang dan periksa status pesanan.')
    } finally {
      setBusyOrder(null)
    }
  }

  async function handleRejectOrder(order: OnlineOrder) {
    const reason = (rejectionDrafts[order.order_number] ?? '').trim()
    if (reason.length < 5) {
      setError(`Isi alasan penolakan untuk ${order.order_number} (minimal 5 karakter).`)
      return
    }
    if (reason.length > 500) {
      setError('Alasan penolakan maksimal 500 karakter.')
      return
    }
    const confirmed = await showAppConfirm({
      title: `Tolak pesanan ${order.order_number}?`,
      description: 'Stok reservasi akan dikembalikan dan pesanan tidak dihitung sebagai penjualan.',
      details: [`Alasan penolakan: ${reason}`],
      tone: 'danger',
      icon: 'alert',
      confirmLabel: 'Tolak pesanan',
      cancelLabel: 'Kembali',
    })
    if (!confirmed) return

    setBusyOrder(order.order_number); setError(''); setMessage('')
    try {
      const { error: rpcError } = await supabase.rpc('admin_reject_online_order', {
        p_order_number: order.order_number,
        p_rejection_reason: reason,
      })
      if (rpcError) throw new Error(rpcError.message)
      setMessage(`Pesanan ${order.order_number} ditolak. Alasan tersimpan dan stok dikembalikan bila masih direservasi.`)
      refreshOrders()
    } catch (err) {
      console.error('Penolakan pesanan online gagal:', err)
      setError(err instanceof Error ? `Penolakan gagal: ${err.message}` : 'Penolakan gagal. Muat ulang dan periksa status pesanan.')
    } finally {
      setBusyOrder(null)
    }
  }


  const normalizedOrderSearch = orderSearch.trim().toLocaleLowerCase('id-ID')
  const filteredOrders = !normalizedOrderSearch
    ? orders
    : orders.filter((order) => {
        const itemText = order.items.flatMap((item) => [
          item.product_name_snapshot,
          item.variant_name_snapshot ?? '',
          item.size_name_snapshot ? `Ukuran ${item.size_name_snapshot}` : '',
          item.sku_snapshot ?? '',
        ]).join(' ')
        const searchableText = [
          order.order_number,
          order.customer_name,
          order.customer_phone ?? '',
          order.customer_address ?? '',
          itemText,
          getOrderState(order).label,
        ].join(' ').toLocaleLowerCase('id-ID')
        return searchableText.includes(normalizedOrderSearch)
      })

  return (
    <main className="admin-shell">
      <AdminSidebar activeItem="online" onLogout={async () => { await supabase.auth.signOut(); navigate('/admin/login', { replace: true }) }} />

      <section className="admin-main">
        <header className="admin-topbar aonline-topbar">
          <div>
            <p className="admin-eyebrow">MANAJEMEN TOKO</p>
            <h1>Pesanan Online</h1>
            <p className="aonline-subtitle">Cocokkan pembayaran dan ongkir melalui WhatsApp, lalu konfirmasi satu kali di website.</p>
          </div>
          <div className="aonline-header-actions">
            <button type="button" className="admin-outline-button" onClick={refreshOrders} disabled={loading}>Muat ulang</button>
          </div>
        </header>
        {message && <div className="admin-data-success" role="status">{message}</div>}
        {error && <div className="admin-data-warning" role="alert">{error}</div>}

        {!loading && orders.length > 0 && (
          <label className="admin-search-field aonline-search-field" htmlFor="admin-online-order-search">
            <span>Cari nomor pesanan, pelanggan, produk, atau motif</span>
            <div className="admin-search-control">
              <SearchIcon className="admin-search-icon" />
              <input id="admin-online-order-search" type="text" value={orderSearch} onChange={(event) => setOrderSearch(event.target.value)} placeholder="Search pesanan online..." autoComplete="off" />
              {orderSearch && <button type="button" className="admin-search-clear" onClick={() => setOrderSearch('')} aria-label="Hapus pencarian">×</button>}
            </div>
            <small>{filteredOrders.length} dari {orders.length} pesanan</small>
          </label>
        )}

        {loading ? <p className="admin-empty-note">Memuat pesanan online...</p> : orders.length === 0 ? (
          <section className="admin-management-card"><div className="admin-empty-state"><h3>Belum ada pesanan online.</h3><p>Pesanan yang dibuat pelanggan akan muncul di halaman ini.</p></div></section>
        ) : filteredOrders.length === 0 ? (
          <AdminEmptySearchState
            kind="order"
            title="Pesanan tidak ditemukan"
            description={`Tidak ada pesanan yang cocok dengan “${orderSearch.trim()}”. Periksa nomor pesanan, nama pelanggan, atau motif yang dicari.`}
            onClear={() => setOrderSearch('')}
          />
        ) : (
          <div className="admin-expand-list aonline-order-list">
            {filteredOrders.map((order) => {
              const state = getOrderState(order)
              const canDecide = order.fulfillment_status === 'awaiting_payment'
                && order.payment_status !== 'paid'
                && !order.stock_released_at
              const busy = busyOrder === order.order_number
              const finalTotal = Number(order.subtotal) + Number(shippingDrafts[order.order_number] ?? 0)
              const isExpanded = expandedOrderId === order.id
              const firstItem = order.items[0]
              const extraItemCount = Math.max(0, order.items.length - 1)
              const totalUnits = order.items.reduce((sum, item) => sum + Number(item.quantity || 0), 0)
              const productSummary = firstItem
                ? `${firstItem.product_name_snapshot}${extraItemCount > 0 ? ` (+${extraItemCount} lainnya)` : ''} · ${totalUnits} unit`
                : 'Belum ada item'
              const priceSummary = order.payment_status === 'paid'
                ? rupiah(order.total_amount)
                : `${rupiah(order.subtotal)} + ongkir`

              return (
                <article className={`admin-expand-item aonline-order-card ${isExpanded ? 'is-open' : ''}`} key={order.id}>
                  <div className="admin-expand-summary admin-print-hide">
                    <div className="admin-expand-summary-main">
                      <div className="admin-expand-primary">
                        <div className="admin-expand-title-row">
                          <span className="admin-expand-title">{order.order_number}</span>
                          <span className={`admin-expand-pill ${state.tone}`}>{state.label}</span>
                        </div>
                        <span className="admin-expand-subtitle">{order.customer_name} · {productSummary}</span>
                      </div>
                      <div className="admin-expand-meta">
                        <span className="admin-expand-price">{priceSummary}</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="admin-expand-toggle"
                      aria-expanded={isExpanded}
                      aria-controls={`online-order-detail-${order.id}`}
                      onClick={() => setExpandedOrderId((current) => (current === order.id ? null : order.id))}
                    >
                      <span>{isExpanded ? 'Tutup Detail' : 'Lihat Detail'}</span>
                      <svg className="admin-expand-chevron" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M5 7.5L10 12.5L15 7.5" />
                      </svg>
                    </button>
                  </div>

                  <div
                    id={`online-order-detail-${order.id}`}
                    className={`admin-expand-panel admin-print-hide ${isExpanded ? 'is-open' : ''}`}
                    aria-hidden={!isExpanded}
                  >
                    <div className="admin-expand-panel-inner">
                      <div className="admin-expand-body">
                        <div className="aonline-card-heading">
                          <div><p className="admin-eyebrow">PESANAN ONLINE</p><h2>{order.order_number}</h2><p>Dibuat {dateLabel(order.created_at)}</p></div>
                          <div className="aonline-statuses">
                            <span className={`aonline-status ${state.tone}`}>{state.label}</span>
                            <span className="aonline-status neutral">{order.payment_status === 'paid' ? 'Lunas' : order.fulfillment_status === 'cancelled' ? 'Tidak dihitung sebagai penjualan' : 'Belum final'}</span>
                          </div>
                        </div>

                        <div className="aonline-print-actions admin-print-hide">
                          <button type="button" className="admin-outline-button" onClick={() => setPrintingOrderId(order.id)} disabled={printingOrderId !== null}>Cetak Struk / Simpan PDF</button>
                          <span>Gunakan untuk menyertakan rincian pesanan pada paket.</span>
                        </div>

                        <div className="aonline-customer-grid">
                          <div><span>Pelanggan</span><strong>{order.customer_name}</strong></div>
                          <div><span>WhatsApp</span><strong>{order.customer_phone || '—'}</strong></div>
                          {order.stock_reserved_until && !order.stock_released_at && order.payment_status !== 'paid' && (
                            <div><span>Batas reservasi stok</span><strong>{dateLabel(order.stock_reserved_until)}</strong></div>
                          )}
                          {order.stock_released_at && <div><span>Status stok</span><strong>Stok sudah dikembalikan</strong></div>}
                          <div className="aonline-address"><span>Alamat</span><strong>{order.customer_address || '—'}</strong></div>
                          {order.notes && <div className="aonline-address"><span>Catatan / ukuran yang diminta</span><strong className="aonline-preserve-lines">{order.notes}</strong></div>}
                        </div>

                        <div className="aonline-items">
                          {order.items.map((item) => <div className="aonline-item" key={item.id}><div><strong>{item.product_name_snapshot}</strong><small>{item.variant_name_snapshot || 'Default'}{item.size_name_snapshot ? ` · Ukuran ${item.size_name_snapshot}` : ''}{item.sku_snapshot ? ` · ${item.sku_snapshot}` : ''} · {item.quantity} unit × {rupiah(item.unit_price)}</small></div><strong>{rupiah(item.line_total)}</strong></div>)}
                        </div>

                        <div className="aonline-totals">
                          <div><span>Subtotal produk</span><strong>{rupiah(order.subtotal)}</strong></div>
                          <div><span>Ongkos kirim</span><strong>{order.shipping_confirmed_at ? rupiah(order.shipping_cost) : 'Menunggu ditentukan admin'}</strong></div>
                          <div className="aonline-total"><span>{order.payment_status === 'paid' ? 'Total akhir (lunas)' : 'Total sementara'}</span><strong>{order.payment_status === 'paid' ? rupiah(order.total_amount) : `${rupiah(order.subtotal)} + ongkir`}</strong></div>
                        </div>

                        {canDecide && (
                          <div className="aonline-decision-panel">
                            <form className="aonline-shipping-form" onSubmit={(event) => void handleConfirmOrder(event, order)}>
                              <h3>Konfirmasi setelah pembayaran disepakati di WhatsApp</h3>
                              <p>Isi ongkir sesuai jasa ekspedisi yang dipilih dan pastikan pembayaran sudah diterima. Satu kali konfirmasi akan menandai pembayaran lunas dan status barang sedang diantar.</p>
                              <label className="admin-field"><span>Ongkos kirim (rupiah) *</span><input type="number" min="0" max="100000000" step="1" value={shippingDrafts[order.order_number] ?? ''} onChange={(event) => setShippingDrafts((current) => ({ ...current, [order.order_number]: event.target.value }))} required disabled={busy} /></label>
                              <div className="aonline-final-total-preview"><span>Perkiraan total akhir</span><strong>{rupiah(finalTotal)}</strong><small>Subtotal produk + ongkos kirim</small></div>
                              <button className="admin-action-button" type="submit" disabled={busy}>{busy ? 'Menyimpan...' : 'Konfirmasi Pembayaran & Pesanan'}</button>
                            </form>
                            <div className="aonline-reject-form">
                              <h3>Tolak pesanan</h3>
                              <label className="admin-field"><span>Alasan penolakan *</span><textarea rows={3} maxLength={500} value={rejectionDrafts[order.order_number] ?? ''} onChange={(event) => setRejectionDrafts((current) => ({ ...current, [order.order_number]: event.target.value }))} placeholder="Stok habis atau pembayaran belum dapat disepakati." disabled={busy} required /></label>
                              <button type="button" className="admin-outline-button aonline-reject-button" disabled={busy} onClick={() => void handleRejectOrder(order)}>{busy ? 'Memproses...' : 'Tolak Pesanan'}</button>
                            </div>
                          </div>
                        )}

                        {order.rejection_reason && <div className="aonline-rejection-message"><strong>Alasan penolakan</strong><p>{order.rejection_reason}</p></div>}
                        {order.fulfillment_status === 'cancelled' && !order.rejection_reason && <div className="aonline-warning">Pesanan dibatalkan pelanggan. Stok reservasi dikembalikan dan pesanan ini tidak masuk perhitungan penjualan.</div>}
                        {order.payment_status === 'paid' && order.fulfillment_status === 'shipped' && <div className="aonline-confirmed-message"><strong>✓ Pembayaran dikonfirmasi dan barang sedang diantar.</strong><p>Konfirmasi melalui WhatsApp telah dicatat di website pada {dateLabel(order.shipping_confirmed_at)}.</p></div>}
                        {order.exclude_from_reports && order.payment_status === 'paid' && <p className="aonline-warning admin-print-hide">Transaksi ini berstatus dikecualikan dari laporan. Riwayat tetap tersimpan.</p>}
                      </div>
                    </div>
                  </div>

                  {printingOrderId === order.id && (
                    <section className="aonline-print-receipt aonline-print-target" aria-label="Struk pesanan online">
                      <div className="aonline-print-receipt-header">
                        <div><p className="aonline-print-receipt-brand">ONONAN BATIK</p><h2>Struk Pesanan Online</h2><p>Dokumen pesanan untuk disertakan pada paket.</p></div>
                        <div className="aonline-print-receipt-number"><span>Nomor pesanan</span><strong>{order.order_number}</strong><span>{dateLabel(order.created_at)}</span></div>
                      </div>
                      <div className={`aonline-print-status ${state.tone}`}>{state.label}{order.payment_status === 'paid' ? ' · LUNAS' : ''}</div>
                      <div className="aonline-print-customer">
                        <div><span>Nama pelanggan</span><strong>{order.customer_name || '—'}</strong></div>
                        <div><span>WhatsApp</span><strong>{order.customer_phone || '—'}</strong></div>
                        <div className="full"><span>Alamat pengiriman</span><strong>{order.customer_address || '—'}</strong></div>
                      </div>
                      <table className="aonline-print-items"><thead><tr><th>Produk</th><th>Harga</th><th>Jumlah</th><th>Subtotal</th></tr></thead>
                        <tbody>{order.items.map((item) => <tr key={item.id}><td><strong>{item.product_name_snapshot}</strong><small>{item.variant_name_snapshot || 'Default'}{item.size_name_snapshot ? ` · Ukuran ${item.size_name_snapshot}` : ''}{item.sku_snapshot ? ` · ${item.sku_snapshot}` : ''}</small></td><td>{rupiah(item.unit_price)}</td><td>{item.quantity}</td><td>{rupiah(item.line_total)}</td></tr>)}</tbody>
                      </table>
                      <div className="aonline-print-totals">
                        <div><span>Subtotal produk</span><strong>{rupiah(order.subtotal)}</strong></div>
                        <div><span>Ongkos kirim</span><strong>{order.shipping_confirmed_at ? rupiah(order.shipping_cost) : 'Menunggu konfirmasi admin'}</strong></div>
                        <div className="grand"><span>{order.shipping_confirmed_at ? 'Total akhir' : 'Total sementara'}</span><strong>{order.shipping_confirmed_at ? rupiah(order.total_amount) : `${rupiah(order.subtotal)} + ongkir`}</strong></div>
                      </div>
                      <div className="aonline-print-payment"><span>Metode pembayaran</span><strong>{order.payment_method === 'bank_transfer' ? 'Transfer bank' : order.payment_method || '—'}</strong><span>Status pembayaran</span><strong>{order.payment_status === 'paid' ? 'Lunas · dikonfirmasi admin' : order.rejection_reason ? 'Tidak diproses' : order.fulfillment_status === 'cancelled' ? 'Dibatalkan' : 'Menunggu konfirmasi admin'}</strong></div>
                      {order.rejection_reason && <div className="aonline-print-rejection"><strong>Alasan penolakan</strong><p>{order.rejection_reason}</p></div>}
                      {order.notes && <p className="aonline-print-notes"><strong>Catatan / ukuran:</strong> {order.notes}</p>}
                      <p className="aonline-print-thanks">Terima kasih telah berbelanja di Ononan Batik.</p>
                    </section>
                  )}
                </article>
              )
            })}
          </div>
        )}
      </section>
    </main>
  )
}
