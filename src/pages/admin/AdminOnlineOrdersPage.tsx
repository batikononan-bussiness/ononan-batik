import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../../lib/supabaseClient'
import './Admin.css'
import './AdminOnlineOrders.css'

type OrderItem = {
  id: string
  product_name_snapshot: string
  variant_name_snapshot: string | null
  sku_snapshot: string | null
  unit_price: number | string
  quantity: number
  line_total: number | string
}

type PaymentAttempt = {
  id: string
  order_id: string
  method: string
  amount: number | string
  status: string
  proof_storage_path: string | null
  transaction_reference: string | null
  notes: string | null
  created_at: string
  verified_at: string | null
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
  payment_instructions: string | null
  items: OrderItem[]
  payments: PaymentAttempt[]
}

function rupiah(value: number | string) {
  return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(Number(value) || 0)
}

function paymentLabel(value: string | null) {
  return value === 'qris' ? 'QRIS' : value === 'bank_transfer' ? 'Transfer bank' : value ?? '—'
}

function statusLabel(value: string) {
  const labels: Record<string, string> = {
    unpaid: 'Menunggu pembayaran', proof_submitted: 'Menunggu verifikasi', paid: 'Lunas', rejected: 'Bukti ditolak', refunded: 'Dikembalikan',
    awaiting_payment: 'Menunggu pembayaran', processing: 'Sedang diproses', packed: 'Dikemas', shipped: 'Dikirim', ready_for_pickup: 'Siap diambil', completed: 'Selesai', cancelled: 'Dibatalkan',
  }
  return labels[value] ?? value
}

function dateLabel(value: string | null) {
  return value ? new Date(value).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' }) : '—'
}

export default function AdminOnlineOrdersPage() {
  const navigate = useNavigate()
  const [orders, setOrders] = useState<OnlineOrder[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [busyOrder, setBusyOrder] = useState<string | null>(null)
  const [shippingDrafts, setShippingDrafts] = useState<Record<string, { cost: string; instructions: string }>>({})
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({})
  const [proofLinks, setProofLinks] = useState<Record<string, string>>({})

  const loadOrders = useCallback(async () => {
    setLoading(true)
    setError('')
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

      const { data: orderRows, error: ordersError } = await supabase
        .from('orders')
        .select('id, order_number, customer_name, customer_phone, customer_address, notes, subtotal, shipping_cost, total_amount, payment_method, payment_status, fulfillment_status, created_at, stock_reserved_until, stock_released_at, shipping_confirmed_at, payment_instructions')
        .eq('channel', 'online')
        .order('created_at', { ascending: false })
        .limit(100)
      if (ordersError) throw ordersError

      const rows = (orderRows ?? []) as Omit<OnlineOrder, 'items' | 'payments'>[]
      if (rows.length === 0) {
        setOrders([])
        return
      }
      const ids = rows.map((order) => order.id)
      const [itemsResult, paymentsResult] = await Promise.all([
        supabase.from('order_items').select('id, order_id, product_name_snapshot, variant_name_snapshot, sku_snapshot, unit_price, quantity, line_total').in('order_id', ids).order('created_at', { ascending: true }),
        supabase.from('payments').select('id, order_id, method, amount, status, proof_storage_path, transaction_reference, notes, created_at, verified_at').in('order_id', ids).order('created_at', { ascending: true }),
      ])
      if (itemsResult.error) throw itemsResult.error
      if (paymentsResult.error) throw paymentsResult.error
      const allItems = (itemsResult.data ?? []) as (OrderItem & { order_id: string })[]
      const allPayments = (paymentsResult.data ?? []) as PaymentAttempt[]
      setOrders(rows.map((order) => ({
        ...order,
        items: allItems.filter((item) => item.order_id === order.id),
        payments: allPayments.filter((payment) => payment.order_id === order.id),
      })))
      setShippingDrafts((current) => {
        const next = { ...current }
        rows.forEach((order) => {
          if (!next[order.order_number]) next[order.order_number] = {
            cost: String(Number(order.shipping_cost) || 0),
            instructions: order.payment_instructions ?? '',
          }
        })
        return next
      })
    } catch (err) {
      console.error('Gagal memuat pesanan online:', err)
      setError(err instanceof Error ? `Pesanan online belum dapat dimuat: ${err.message}` : 'Pesanan online belum dapat dimuat. Periksa koneksi database.')
    } finally {
      setLoading(false)
    }
  }, [navigate])

  useEffect(() => { void loadOrders() }, [loadOrders, reloadKey])

  async function handleConfirmShipping(event: FormEvent<HTMLFormElement>, order: OnlineOrder) {
    event.preventDefault()
    const draft = shippingDrafts[order.order_number]
    const cost = Number(draft?.cost)
    if (!Number.isFinite(cost) || cost < 0 || !Number.isInteger(cost)) {
      setError('Ongkos kirim harus berupa angka rupiah bulat 0 atau lebih.')
      return
    }
    if (!draft?.instructions.trim()) {
      setError('Instruksi pembayaran wajib diisi sebelum pesanan dibuka untuk pembayaran.')
      return
    }
    setBusyOrder(order.order_number); setError(''); setMessage('')
    try {
      const { error: rpcError } = await supabase.rpc('admin_confirm_online_order_shipping', {
        p_order_number: order.order_number,
        p_shipping_cost: cost,
        p_payment_instructions: draft.instructions.trim(),
      })
      if (rpcError) { setError(`Konfirmasi ongkir gagal: ${rpcError.message}`); return }
      setMessage(`Ongkir dan instruksi pembayaran untuk ${order.order_number} berhasil disimpan.`)
      setReloadKey((key) => key + 1)
    } catch (err) {
      console.error('Konfirmasi ongkir gagal:', err)
      setError('Konfirmasi ongkir gagal. Coba muat ulang dan periksa status pesanan.')
    } finally { setBusyOrder(null) }
  }

  async function handleVerifyPayment(order: OnlineOrder, approve: boolean) {
    const note = reviewNotes[order.order_number]?.trim() ?? ''
    if (!approve && !note) {
      setError('Isi alasan penolakan bukti pembayaran sebelum menolak.')
      return
    }
    const verb = approve ? 'menyetujui' : 'menolak'
    if (!window.confirm(`Yakin ${verb} bukti pembayaran untuk ${order.order_number}? Pastikan file bukti sudah diperiksa.`)) return
    setBusyOrder(order.order_number); setError(''); setMessage('')
    try {
      const { error: rpcError } = await supabase.rpc('admin_verify_online_payment', {
        p_order_number: order.order_number,
        p_approve: approve,
        p_note: note || null,
      })
      if (rpcError) { setError(`Verifikasi gagal: ${rpcError.message}`); return }
      setMessage(approve
        ? `Pembayaran ${order.order_number} diverifikasi. Pesanan kini berstatus Lunas dan diproses.`
        : `Bukti ${order.order_number} ditolak. Pelanggan bisa mengirim ulang selama reservasi masih berlaku.`)
      setReloadKey((key) => key + 1)
    } catch (err) {
      console.error('Verifikasi pembayaran gagal:', err)
      setError('Verifikasi pembayaran gagal. Periksa koneksi lalu coba lagi.')
    } finally { setBusyOrder(null) }
  }

  async function handleViewProof(payment: PaymentAttempt) {
    if (!payment.proof_storage_path) { setError('Belum ada file bukti untuk percobaan pembayaran ini.'); return }
    setError('')
    const { data, error: signedError } = await supabase.storage.from('payment-proofs').createSignedUrl(payment.proof_storage_path, 60)
    if (signedError || !data?.signedUrl) { setError(`Bukti belum dapat dibuka: ${signedError?.message ?? 'URL tidak tersedia'}`); return }
    setProofLinks((current) => ({ ...current, [payment.id]: data.signedUrl }))
  }

  async function handleCleanup() {
    setError(''); setMessage('')
    const { data, error: rpcError } = await supabase.rpc('admin_release_expired_online_reservations')
    if (rpcError) { setError(`Pembersihan reservasi gagal: ${rpcError.message}`); return }
    setMessage(`Pembersihan selesai. ${Number(data) || 0} reservasi kedaluwarsa dilepas.`)
    setReloadKey((key) => key + 1)
  }

  return (
    <main className="admin-shell">
      <aside className="admin-sidebar">
        <button className="admin-sidebar-brand aonline-brand-button" onClick={() => navigate('/admin/dashboard')} type="button" aria-label="Ke dashboard">
          <span className="admin-logo-placeholder">LOGO</span><span>ONONAN<strong>BATIK</strong></span>
        </button>
        <p className="admin-sidebar-caption">MENU UTAMA</p>
        <nav className="admin-sidebar-nav" aria-label="Navigasi admin">
          <button className="admin-nav-item" onClick={() => navigate('/admin/dashboard')} type="button"><span>▦</span> Dashboard</button>
          <button className="admin-nav-item" onClick={() => navigate('/admin/transactions')} type="button"><span>▤</span> Transaksi Offline</button>
          <button className="admin-nav-item active" aria-current="page" type="button"><span>▤</span> Pesanan Online</button>
          <button className="admin-nav-item" onClick={() => navigate('/admin/products')} type="button"><span>◇</span> Produk & Stok</button>
          <button className="admin-nav-item" disabled title="Modul laporan akan dibuat berikutnya" type="button"><span>▥</span> Laporan Penjualan<small className="admin-nav-soon">Nanti</small></button>
        </nav>
        <button className="admin-logout-button" type="button" onClick={async () => { await supabase.auth.signOut(); navigate('/admin/login', { replace: true }) }}>↪ Keluar</button>
      </aside>

      <section className="admin-main">
        <header className="admin-topbar aonline-topbar">
          <div><p className="admin-eyebrow">MANAJEMEN TOKO</p><h1>Pesanan Online</h1><p className="aonline-subtitle">Konfirmasi ongkir, lihat bukti bayar, lalu verifikasi pembayaran.</p></div>
          <div className="aonline-header-actions">
            <button type="button" className="admin-outline-button" onClick={() => setReloadKey((key) => key + 1)} disabled={loading}>Muat ulang</button>
            <button type="button" className="admin-outline-button" onClick={() => void handleCleanup()} disabled={loading}>Bersihkan reservasi kedaluwarsa</button>
          </div>
        </header>
        {message && <div className="admin-data-success" role="status">{message}</div>}
        {error && <div className="admin-data-warning" role="alert">{error}</div>}

        {loading ? <p className="admin-empty-note">Memuat pesanan online...</p> : orders.length === 0 ? (
          <section className="admin-management-card"><div className="admin-empty-state"><h3>Belum ada pesanan online.</h3><p>Pesanan yang dibuat pelanggan akan muncul di halaman ini.</p></div></section>
        ) : (
          <div className="aonline-order-list">
            {orders.map((order) => {
              const latestPayment = [...order.payments].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())[0] ?? null
              const expired = Boolean(order.stock_reserved_until && new Date(order.stock_reserved_until).getTime() <= Date.now())
              const canConfirm = ['unpaid', 'rejected'].includes(order.payment_status) && order.fulfillment_status === 'awaiting_payment' && !order.stock_released_at && !expired && latestPayment?.status !== 'proof_submitted'
              return (
                <article className="admin-management-card aonline-order-card" key={order.id}>
                  <div className="aonline-card-heading">
                    <div><p className="admin-eyebrow">PESANAN ONLINE</p><h2>{order.order_number}</h2><p>Dibuat {dateLabel(order.created_at)}</p></div>
                    <div className="aonline-statuses"><span className={`aonline-status ${order.payment_status}`}>{statusLabel(order.payment_status)}</span><span className="aonline-status neutral">{statusLabel(order.fulfillment_status)}</span></div>
                  </div>
                  <div className="aonline-customer-grid">
                    <div><span>Pelanggan</span><strong>{order.customer_name}</strong></div>
                    <div><span>WhatsApp</span><strong>{order.customer_phone || '—'}</strong></div>
                    <div className="aonline-address"><span>Alamat</span><strong>{order.customer_address || '—'}</strong></div>
                    {order.notes && <div className="aonline-address"><span>Catatan pelanggan</span><strong>{order.notes}</strong></div>}
                  </div>
                  <div className="aonline-items">
                    {order.items.map((item) => <div className="aonline-item" key={item.id}><div><strong>{item.product_name_snapshot}</strong><small>{item.variant_name_snapshot || 'Default'}{item.sku_snapshot ? ` · ${item.sku_snapshot}` : ''} · {item.quantity} unit × {rupiah(item.unit_price)}</small></div><strong>{rupiah(item.line_total)}</strong></div>)}
                  </div>
                  <div className="aonline-totals"><div><span>Subtotal</span><strong>{rupiah(order.subtotal)}</strong></div><div><span>Ongkos kirim</span><strong>{order.shipping_confirmed_at ? rupiah(order.shipping_cost) : 'Belum dikonfirmasi'}</strong></div><div className="aonline-total"><span>Total</span><strong>{order.shipping_confirmed_at ? rupiah(order.total_amount) : 'Belum final'}</strong></div></div>

                  {canConfirm && (
                    <form className="aonline-shipping-form" onSubmit={(event) => void handleConfirmShipping(event, order)}>
                      <h3>{order.shipping_confirmed_at ? 'Perbarui ongkir dan instruksi' : 'Konfirmasi ongkos kirim & instruksi pembayaran'}</h3>
                      <label className="admin-field"><span>Ongkos kirim (rupiah) *</span><input type="number" min="0" step="1" value={shippingDrafts[order.order_number]?.cost ?? String(Number(order.shipping_cost) || 0)} onChange={(event) => setShippingDrafts((current) => ({ ...current, [order.order_number]: { cost: event.target.value, instructions: current[order.order_number]?.instructions ?? order.payment_instructions ?? '' } }))} required /></label>
                      <label className="admin-field"><span>Instruksi pembayaran resmi *</span><textarea rows={3} maxLength={2000} value={shippingDrafts[order.order_number]?.instructions ?? order.payment_instructions ?? ''} onChange={(event) => setShippingDrafts((current) => ({ ...current, [order.order_number]: { cost: current[order.order_number]?.cost ?? String(Number(order.shipping_cost) || 0), instructions: event.target.value } }))} placeholder="Contoh: Transfer ke BANK ... nomor rekening ... atas nama ... / atau instruksi QRIS resmi" required /></label>
                      <p className="aonline-warning">Masukkan hanya rekening/QRIS resmi milik toko. Setelah disimpan, pelanggan dapat melihat instruksi lewat tautan pelacakan dan mengirim bukti pembayaran.</p>
                      <button className="admin-action-button" type="submit" disabled={busyOrder === order.order_number}>{busyOrder === order.order_number ? 'Menyimpan...' : 'Konfirmasi Ongkir & Instruksi'}</button>
                    </form>
                  )}

                  {order.shipping_confirmed_at && order.payment_instructions && <div className="aonline-instructions"><span>Instruksi pembayaran yang dikirim</span><p>{order.payment_instructions}</p><small>Dikonfirmasi {dateLabel(order.shipping_confirmed_at)}</small></div>}
                  {expired && !order.stock_released_at && order.payment_status !== 'paid' && <p className="aonline-warning">Masa reservasi sudah lewat. Gunakan tombol pembersihan reservasi di atas jika bukti tidak sedang menunggu verifikasi.</p>}

                  {latestPayment && <div className="aonline-payment-block"><h3>Percobaan pembayaran terbaru</h3><p>Metode: <strong>{paymentLabel(latestPayment.method)}</strong> · Nominal: <strong>{rupiah(latestPayment.amount)}</strong></p><p>Status: <strong>{statusLabel(latestPayment.status)}</strong>{latestPayment.transaction_reference ? ` · Referensi: ${latestPayment.transaction_reference}` : ''}</p><p>Diterima: {dateLabel(latestPayment.created_at)}</p>
                    {latestPayment.proof_storage_path && <div className="aonline-proof-actions"><button type="button" className="admin-outline-button" onClick={() => void handleViewProof(latestPayment)}>Buat tautan aman untuk melihat bukti</button>{proofLinks[latestPayment.id] && <a href={proofLinks[latestPayment.id]} target="_blank" rel="noreferrer">Buka bukti pembayaran (tautan 60 detik)</a>}</div>}
                    {order.payment_status === 'proof_submitted' && <div className="aonline-review"><label className="admin-field"><span>Catatan verifikasi (wajib bila menolak)</span><input value={reviewNotes[order.order_number] ?? ''} maxLength={1000} onChange={(event) => setReviewNotes((current) => ({ ...current, [order.order_number]: event.target.value }))} placeholder="Catatan untuk pelanggan" /></label><div className="aonline-review-actions"><button type="button" className="admin-action-button" disabled={busyOrder === order.order_number} onClick={() => void handleVerifyPayment(order, true)}>Setujui & Tandai Lunas</button><button type="button" className="admin-outline-button" disabled={busyOrder === order.order_number} onClick={() => void handleVerifyPayment(order, false)}>Tolak Bukti</button></div><p className="aonline-warning">Periksa bukti dan pastikan dana benar-benar masuk ke rekening toko sebelum menyetujui. Menyetujui akan mengubah status menjadi lunas.</p></div>}
                  </div>}
                  {order.stock_released_at && <p className="aonline-warning">Reservasi stok dilepas pada {dateLabel(order.stock_released_at)}. Hubungi pelanggan bila perlu pesanan baru.</p>}
                </article>
              )
            })}
          </div>
        )}
      </section>
    </main>
  )
}
