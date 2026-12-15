import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../../lib/supabaseClient'
import './Admin.css'
import './AdminExpandDetail.css'
import AdminSidebar from './AdminSidebar'
import SearchIcon from '../../components/SearchIcon'
import AdminEmptySearchState from '../../components/AdminEmptySearchState'
import '../../SearchStyles.css'
import '../../AdminSearchFix.css'
import { showAppConfirm } from '../../lib/showAppConfirm'

type InventoryVariant = {
  id: string
  product_id: string
  product_name: string
  variant_name: string
  sku: string | null
  price: number | string
  stock_quantity: number
}

type OrderRecord = {
  id: string
  order_number: string
  channel: 'online' | 'offline'
  customer_name: string
  customer_phone: string | null
  notes: string | null
  subtotal: number | string
  shipping_cost: number | string
  total_amount: number | string
  payment_method: 'cash' | 'bank_transfer' | 'qris' | 'other' | null
  payment_status: string
  fulfillment_status: string
  created_at: string
}

type OrderItemRecord = {
  id: string
  product_name_snapshot: string
  variant_name_snapshot: string | null
  size_name_snapshot: string | null
  sku_snapshot: string | null
  unit_price: number | string
  quantity: number
  line_total: number | string
}

type ReceiptData = {
  order: OrderRecord
  items: OrderItemRecord[]
}

type CartLine = {
  variantId: string
  quantity: number
}

type OfflineSaleResult = {
  order_id: string
  order_number: string
  channel: string
  payment_status: string
  fulfillment_status: string
  subtotal: number | string
  shipping_cost: number | string
  total_amount: number | string
}

function rupiah(value: number | string) {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(Number(value) || 0)
}

function paymentMethodLabel(method: string | null) {
  const labels: Record<string, string> = {
    cash: 'Tunai',
    bank_transfer: 'Transfer bank',
    qris: 'QRIS',
    other: 'Lainnya',
  }
  return method ? labels[method] ?? method : '—'
}

function dateLabel(value: string) {
  return new Date(value).toLocaleString('id-ID', {
    dateStyle: 'medium',
    timeStyle: 'short',
  })
}

export default function AdminTransactionsPage() {
  const navigate = useNavigate()
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [variants, setVariants] = useState<InventoryVariant[]>([])
  const [orders, setOrders] = useState<OrderRecord[]>([])
  const [cart, setCart] = useState<CartLine[]>([])
  const [search, setSearch] = useState('')
  const [customerName, setCustomerName] = useState('')
  const [customerPhone, setCustomerPhone] = useState('')
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'bank_transfer' | 'qris' | 'other'>('cash')
  const [notes, setNotes] = useState('')
  const [pageError, setPageError] = useState('')
  const [message, setMessage] = useState('')
  const [receipt, setReceipt] = useState<ReceiptData | null>(null)
  const [receiptLoading, setReceiptLoading] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null)

  const loadPageData = useCallback(async () => {
    try {
      const { data: { session }, error: sessionError } = await supabase.auth.getSession()
      if (sessionError || !session) {
        navigate('/admin/login', { replace: true })
        return
      }

      const { data: profile, error: profileError } = await supabase
        .from('admin_profiles')
        .select('role, is_active')
        .eq('user_id', session.user.id)
        .maybeSingle()

      if (profileError || !profile || !profile.is_active || !['owner', 'admin'].includes(profile.role)) {
        await supabase.auth.signOut()
        navigate('/admin/login', { replace: true })
        return
      }

      const [productResult, variantResult, orderResult] = await Promise.all([
        supabase
          .from('products')
          .select('id, name, is_active')
          .eq('is_active', true),
        supabase
          .from('product_variants')
          .select('id, product_id, variant_name, sku, price, stock_quantity, is_active')
          .eq('is_active', true)
          .order('created_at', { ascending: true }),
        supabase
          .from('orders')
          .select('id, order_number, channel, customer_name, customer_phone, notes, subtotal, shipping_cost, total_amount, payment_method, payment_status, fulfillment_status, created_at')
          .eq('channel', 'offline')
          .order('created_at', { ascending: false })
          .limit(50),
      ])

      const queryError = productResult.error || variantResult.error || orderResult.error
      if (queryError) {
        setPageError(`Data transaksi belum dapat dimuat: ${queryError.message}`)
        return
      }

      const productNames = new Map(
        ((productResult.data ?? []) as { id: string; name: string; is_active: boolean }[])
          .map((product) => [product.id, product.name]),
      )

      const availableVariants = ((variantResult.data ?? []) as Omit<InventoryVariant, 'product_name'>[])
        .filter((variant) => productNames.has(variant.product_id))
        .map((variant) => ({
          ...variant,
          product_name: productNames.get(variant.product_id) ?? 'Produk',
        })) as InventoryVariant[]

      setVariants(availableVariants)
      setOrders((orderResult.data ?? []) as OrderRecord[])

      // Bersihkan item dari keranjang bila varian sudah dinonaktifkan atau dihapus.
      const activeIds = new Set(availableVariants.map((variant) => variant.id))
      setCart((current) => current.filter((line) => activeIds.has(line.variantId)))
    } catch (error) {
      console.error('Gagal memuat transaksi:', error)
      setPageError('Gagal menghubungi database. Periksa koneksi lalu muat ulang halaman.')
    } finally {
      setLoading(false)
    }
  }, [navigate])

  useEffect(() => {
    // Jadwalkan pemuatan setelah effect selesai agar tidak memicu setState sinkron.
    const timer = window.setTimeout(() => {
      void loadPageData()
    }, 0)
    return () => window.clearTimeout(timer)
  }, [loadPageData, reloadKey])

  function refreshPageData() {
    setLoading(true)
    setPageError('')
    setReloadKey((key) => key + 1)
  }

  const filteredVariants = useMemo(() => {
    const query = search.trim().toLocaleLowerCase('id-ID')
    if (!query) return variants
    return variants.filter((variant) =>
      `${variant.product_name} ${variant.variant_name} ${variant.sku ?? ''}`
        .toLocaleLowerCase('id-ID')
        .includes(query),
    )
  }, [search, variants])

  const cartDetails = useMemo(() => cart.flatMap((line) => {
    const variant = variants.find((item) => item.id === line.variantId)
    if (!variant) return []
    return [{ variant, quantity: line.quantity, lineTotal: Number(variant.price) * line.quantity }]
  }), [cart, variants])

  const cartTotal = cartDetails.reduce((total, line) => total + line.lineTotal, 0)

  function addToCart(variant: InventoryVariant) {
    setPageError('')
    setMessage('')
    if (variant.stock_quantity <= 0) {
      setPageError(`Stok ${variant.product_name} (${variant.variant_name}) sedang habis.`)
      return
    }

    const existing = cart.find((line) => line.variantId === variant.id)
    if (existing && existing.quantity >= variant.stock_quantity) {
      setPageError(`Jumlah ${variant.product_name} tidak boleh melebihi stok tersedia (${variant.stock_quantity}).`)
      return
    }
    setCart((current) => {
      const currentLine = current.find((line) => line.variantId === variant.id)
      if (!currentLine) return [...current, { variantId: variant.id, quantity: 1 }]
      return current.map((line) => line.variantId === variant.id
        ? { ...line, quantity: line.quantity + 1 }
        : line,
      )
    })
  }

  function changeQuantity(variantId: string, quantityValue: string) {
    const quantity = Number(quantityValue)
    const variant = variants.find((item) => item.id === variantId)
    if (!variant) return
    if (!Number.isInteger(quantity) || quantity < 1) {
      setCart((current) => current.filter((line) => line.variantId !== variantId))
      return
    }
    if (quantity > variant.stock_quantity) {
      setPageError(`Stok tersedia untuk ${variant.product_name} hanya ${variant.stock_quantity}.`)
      return
    }
    setPageError('')
    setCart((current) => current.map((line) => line.variantId === variantId ? { ...line, quantity } : line))
  }

  async function loadReceipt(orderId: string) {
    setReceiptLoading(true)
    setPageError('')
    try {
      const [orderResult, itemsResult] = await Promise.all([
        supabase
          .from('orders')
          .select('id, order_number, channel, customer_name, customer_phone, notes, subtotal, shipping_cost, total_amount, payment_method, payment_status, fulfillment_status, created_at')
          .eq('id', orderId)
          .single(),
        supabase
          .from('order_items')
          .select('id, product_name_snapshot, variant_name_snapshot, size_name_snapshot, sku_snapshot, unit_price, quantity, line_total')
          .eq('order_id', orderId)
          .order('created_at', { ascending: true }),
      ])

      if (orderResult.error || itemsResult.error || !orderResult.data) {
        setPageError(`Nota belum dapat dimuat: ${orderResult.error?.message ?? itemsResult.error?.message ?? 'Data tidak ditemukan.'}`)
        return
      }
      setReceipt({
        order: orderResult.data as OrderRecord,
        items: (itemsResult.data ?? []) as OrderItemRecord[],
      })
      window.setTimeout(() => {
        document.getElementById('admin-receipt')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      }, 50)
    } catch (error) {
      console.error('Gagal memuat nota:', error)
      setPageError('Nota belum dapat dimuat. Silakan coba kembali.')
    } finally {
      setReceiptLoading(false)
    }
  }

  async function handleCreateSale(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setPageError('')
    setMessage('')
    if (cart.length === 0) {
      setPageError('Tambahkan minimal satu produk ke daftar transaksi.')
      return
    }

    for (const line of cart) {
      const variant = variants.find((item) => item.id === line.variantId)
      if (!variant || line.quantity > variant.stock_quantity) {
        setPageError('Ada jumlah barang yang melebihi stok terbaru. Muat ulang data sebelum melanjutkan.')
        return
      }
    }

    const confirmed = await showAppConfirm({
      title: 'Catat transaksi offline?',
      description: 'Transaksi akan langsung dicatat sebagai LUNAS dan stok akan berkurang. Lanjutkan hanya jika pembayaran sudah diterima.',
      details: [`Total transaksi: ${rupiah(cartTotal)}`],
      tone: 'success',
      icon: 'receipt',
      confirmLabel: 'Catat transaksi',
      cancelLabel: 'Periksa lagi',
    })
    if (!confirmed) return

    setSubmitting(true)
    try {
      const { data, error } = await supabase.rpc('create_offline_sale', {
        p_items: cart.map((line) => ({ variant_id: line.variantId, quantity: line.quantity })),
        p_customer_name: customerName.trim() || 'Pelanggan Offline',
        p_customer_phone: customerPhone.trim() || null,
        p_payment_method: paymentMethod,
        p_notes: notes.trim() || null,
      })

      if (error) {
        setPageError(`Transaksi gagal dibuat: ${error.message}`)
        return
      }

      const result = data as OfflineSaleResult
      setMessage(`Transaksi ${result.order_number} berhasil dicatat. Total ${rupiah(result.total_amount)}.`)
      setCart([])
      setCustomerName('')
      setCustomerPhone('')
      setPaymentMethod('cash')
      setNotes('')
      refreshPageData()
      await loadReceipt(result.order_id)
    } catch (error) {
      console.error('Gagal membuat transaksi offline:', error)
      setPageError('Transaksi belum berhasil dibuat. Periksa koneksi, lalu muat ulang sebelum mencoba lagi agar tidak terjadi transaksi ganda.')
    } finally {
      setSubmitting(false)
    }
  }

  function handleLogout() {
    void supabase.auth.signOut().then(({ error }) => {
      if (error) {
        setPageError('Gagal keluar. Silakan coba kembali.')
        return
      }
      navigate('/admin/login', { replace: true })
    })
  }

  return (
    <main className="admin-shell">
      <AdminSidebar activeItem="offline" onLogout={handleLogout} />

      <section className="admin-main">
        <header className="admin-topbar admin-print-hide">
          <div>
            <p className="admin-eyebrow">OPERASIONAL TOKO</p>
            <h1>Pesanan &amp; Transaksi</h1>
          </div>
          <button className="admin-outline-button" type="button" onClick={refreshPageData} disabled={loading}>
            {loading ? 'Memuat...' : 'Muat ulang data'}
          </button>
        </header>

        {message && <div className="admin-data-success admin-print-hide" role="status">{message}</div>}
        {pageError && <div className="admin-data-warning admin-print-hide" role="alert">{pageError}</div>}

        <section className="admin-management-card admin-print-hide">
          <p className="admin-eyebrow">PENJUALAN LANGSUNG</p>
          <h2>Buat transaksi offline</h2>
          <p className="admin-section-description">
            Gunakan untuk pembelian langsung di toko. Transaksi akan langsung berstatus lunas dan mengurangi stok setelah pembayaran benar-benar diterima.
          </p>

          <form onSubmit={handleCreateSale} className="admin-transaction-layout">
            <div className="admin-transaction-products">
              <label className="admin-search-field">
                <span>Cari produk, varian, atau SKU</span>
                <div className="admin-search-control">
                  <SearchIcon className="admin-search-icon" />
                  <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search produk..." autoComplete="off" />
                  {search && <button type="button" className="admin-search-clear" onClick={() => setSearch('')} aria-label="Hapus pencarian">×</button>}
                </div>
              </label>

              {loading ? (
                <p className="admin-empty-note">Memuat produk dan stok...</p>
              ) : filteredVariants.length === 0 ? (
                variants.length === 0 ? (
                  <AdminEmptySearchState
                    kind="product"
                    title="Belum ada produk aktif"
                    description="Produk dan varian aktif akan muncul di sini saat membuat transaksi offline. Periksa kembali menu Produk & Stok."
                  />
                ) : (
                  <AdminEmptySearchState
                    kind="product"
                    title="Produk atau motif tidak ditemukan"
                    description={`Tidak ada produk, motif, atau SKU yang cocok dengan pencarian “${search.trim()}”. Coba kata kunci lain.`}
                    onClear={() => setSearch('')}
                  />
                )
              ) : (
                <div className="admin-transaction-product-list">
                  {filteredVariants.map((variant) => (
                    <article className="admin-transaction-product" key={variant.id}>
                      <div>
                        <strong>{variant.product_name}</strong>
                        <span>{variant.variant_name}{variant.sku ? ` · SKU ${variant.sku}` : ''}</span>
                        <b>{rupiah(variant.price)}</b>
                        <small className={variant.stock_quantity <= 0 ? 'admin-stock-out' : 'admin-stock-available'}>
                          {variant.stock_quantity <= 0 ? 'Stok habis' : `Stok: ${variant.stock_quantity}`}
                        </small>
                      </div>
                      <button type="button" className="admin-action-button" onClick={() => addToCart(variant)} disabled={variant.stock_quantity <= 0 || submitting}>
                        Tambah
                      </button>
                    </article>
                  ))}
                </div>
              )}
            </div>

            <div className="admin-transaction-checkout">
              <h3>Detail penjualan</h3>
              {cartDetails.length === 0 ? (
                <p className="admin-empty-note">Belum ada barang dipilih.</p>
              ) : (
                <div className="admin-cart-lines">
                  {cartDetails.map(({ variant, quantity, lineTotal }) => (
                    <div className="admin-cart-line" key={variant.id}>
                      <div className="admin-cart-line-heading">
                        <strong>{variant.product_name}</strong>
                        <button type="button" className="admin-text-button" onClick={() => setCart((current) => current.filter((line) => line.variantId !== variant.id))} disabled={submitting}>Hapus</button>
                      </div>
                      <span>{variant.variant_name} · {rupiah(variant.price)} per item</span>
                      <div className="admin-cart-line-bottom">
                        <label className="admin-field admin-quantity-field">
                          <span>Jumlah</span>
                          <input type="number" min="1" max={variant.stock_quantity} step="1" value={quantity} onChange={(event) => changeQuantity(variant.id, event.target.value)} disabled={submitting} />
                        </label>
                        <strong>{rupiah(lineTotal)}</strong>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="admin-cart-total"><span>Total belanja</span><strong>{rupiah(cartTotal)}</strong></div>

              <div className="admin-transaction-customer-fields">
                <label className="admin-field">
                  <span>Nama pelanggan (opsional)</span>
                  <input value={customerName} onChange={(event) => setCustomerName(event.target.value)} placeholder="Pelanggan Offline" disabled={submitting} />
                </label>
                <label className="admin-field">
                  <span>Nomor telepon (opsional)</span>
                  <input value={customerPhone} onChange={(event) => setCustomerPhone(event.target.value)} inputMode="tel" placeholder="08xxxxxxxxxx" disabled={submitting} />
                </label>
                <label className="admin-field">
                  <span>Metode pembayaran yang sudah diterima</span>
                  <select value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value as typeof paymentMethod)} disabled={submitting}>
                    <option value="cash">Tunai</option>
                    <option value="bank_transfer">Transfer bank</option>
                    <option value="qris">QRIS</option>
                    <option value="other">Lainnya</option>
                  </select>
                </label>
                <label className="admin-field">
                  <span>Catatan (opsional)</span>
                  <textarea rows={2} value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Catatan untuk transaksi" disabled={submitting} />
                </label>
              </div>
              <button className="admin-action-button admin-submit-sale" type="submit" disabled={submitting || cart.length === 0 || loading}>
                {submitting ? 'Menyimpan transaksi...' : 'Konfirmasi & Simpan Transaksi'}
              </button>
              <p className="admin-transaction-caution">Transaksi yang disimpan langsung dianggap lunas/selesai. Pastikan jumlah, harga, dan penerimaan pembayaran benar sebelum konfirmasi.</p>
            </div>
          </form>
        </section>

        <section className="admin-management-card admin-print-hide">
          <div className="admin-section-heading">
            <div>
              <p className="admin-eyebrow">RIWAYAT PENJUALAN</p>
              <h2>Transaksi offline terbaru</h2>
            </div>
            <span className="admin-result-count">{orders.length} transaksi terakhir</span>
          </div>
          {loading ? (
            <p className="admin-empty-note">Memuat riwayat transaksi...</p>
          ) : orders.length === 0 ? (
            <div className="admin-empty-state">
              <h3>Belum ada transaksi offline.</h3>
              <p>Transaksi yang berhasil disimpan akan muncul di sini. Data asli toko belum perlu dimasukkan sampai kamu siap menguji.</p>
            </div>
          ) : (
            <div className="admin-expand-list">
              {orders.map((order) => {
                const isExpanded = expandedOrderId === order.id
                return (
                  <article className={`admin-expand-item ${isExpanded ? 'is-open' : ''}`} key={order.id}>
                    <div className="admin-expand-summary">
                      <div className="admin-expand-summary-main">
                        <div className="admin-expand-primary">
                          <div className="admin-expand-title-row">
                            <span className="admin-expand-title">{order.order_number}</span>
                            <span className="admin-expand-pill normal">
                              {order.payment_status === 'paid' ? 'Lunas' : order.payment_status}
                            </span>
                          </div>
                          <span className="admin-expand-subtitle">
                            {order.customer_name} · {paymentMethodLabel(order.payment_method)}
                          </span>
                        </div>
                        <div className="admin-expand-meta">
                          <span className="admin-expand-price">{rupiah(order.total_amount)}</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        className="admin-expand-toggle"
                        aria-expanded={isExpanded}
                        aria-controls={`offline-order-detail-${order.id}`}
                        onClick={() => setExpandedOrderId((current) => (current === order.id ? null : order.id))}
                      >
                        <span>{isExpanded ? 'Tutup Detail' : 'Lihat Detail'}</span>
                        <svg className="admin-expand-chevron" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="M5 7.5L10 12.5L15 7.5" />
                        </svg>
                      </button>
                    </div>

                    <div
                      id={`offline-order-detail-${order.id}`}
                      className={`admin-expand-panel ${isExpanded ? 'is-open' : ''}`}
                      aria-hidden={!isExpanded}
                    >
                      <div className="admin-expand-panel-inner">
                        <div className="admin-expand-body">
                          <div className="admin-expand-detail-grid">
                            <div className="admin-expand-detail-field">
                              <span>Waktu transaksi</span>
                              <strong>{dateLabel(order.created_at)}</strong>
                            </div>
                            <div className="admin-expand-detail-field">
                              <span>Nomor transaksi</span>
                              <strong>{order.order_number}</strong>
                            </div>
                            <div className="admin-expand-detail-field">
                              <span>Pelanggan</span>
                              <strong>{order.customer_name}</strong>
                              <small>{order.customer_phone || 'Tanpa nomor telepon'}</small>
                            </div>
                            <div className="admin-expand-detail-field">
                              <span>Pembayaran</span>
                              <strong>{paymentMethodLabel(order.payment_method)}</strong>
                            </div>
                            <div className="admin-expand-detail-field">
                              <span>Subtotal</span>
                              <strong>{rupiah(order.subtotal)}</strong>
                            </div>
                            <div className="admin-expand-detail-field">
                              <span>Total</span>
                              <strong>{rupiah(order.total_amount)}</strong>
                            </div>
                            {order.notes && (
                              <div className="admin-expand-detail-field is-full">
                                <span>Catatan</span>
                                <strong>{order.notes}</strong>
                              </div>
                            )}
                          </div>
                          <div className="admin-expand-actions">
                            <button
                              className="admin-outline-button"
                              type="button"
                              onClick={() => void loadReceipt(order.id)}
                              disabled={receiptLoading}
                            >
                              {receiptLoading ? 'Memuat...' : 'Lihat / Cetak Struk'}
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

        {receipt && (
          <section className="admin-receipt-print" id="admin-receipt" aria-label="Nota transaksi">
            <div className="admin-receipt-header">
              <div>
                <p className="admin-receipt-kicker">ONONAN BATIK</p>
                <h2>Nota Penjualan</h2>
                <p>Transaksi offline</p>
              </div>
              <div className="admin-receipt-number">
                <strong>{receipt.order.order_number}</strong>
                <span>{dateLabel(receipt.order.created_at)}</span>
              </div>
            </div>
            <div className="admin-receipt-customer">
              <span>Pelanggan</span><strong>{receipt.order.customer_name}</strong>
              <span>Telepon</span><strong>{receipt.order.customer_phone || '—'}</strong>
              <span>Pembayaran</span><strong>{paymentMethodLabel(receipt.order.payment_method)} · Lunas</strong>
            </div>
            <div className="admin-table-scroll">
              <table className="admin-stock-table admin-receipt-table">
                <thead><tr><th>Produk</th><th>Harga</th><th>Jumlah</th><th>Subtotal</th></tr></thead>
                <tbody>
                  {receipt.items.map((item) => (
                    <tr key={item.id}>
                      <td><strong>{item.product_name_snapshot}</strong><small>{item.variant_name_snapshot || 'Default'}{item.size_name_snapshot ? ` · Ukuran ${item.size_name_snapshot}` : ''}{item.sku_snapshot ? ` · ${item.sku_snapshot}` : ''}</small></td>
                      <td>{rupiah(item.unit_price)}</td>
                      <td>{item.quantity}</td>
                      <td>{rupiah(item.line_total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="admin-receipt-totals">
              <div><span>Subtotal</span><strong>{rupiah(receipt.order.subtotal)}</strong></div>
              <div><span>Pengiriman</span><strong>{rupiah(receipt.order.shipping_cost)}</strong></div>
              <div className="admin-receipt-grand-total"><span>Total</span><strong>{rupiah(receipt.order.total_amount)}</strong></div>
            </div>
            {receipt.order.notes && <p className="admin-receipt-notes"><strong>Catatan:</strong> {receipt.order.notes}</p>}
            <p className="admin-receipt-thankyou">Terima kasih telah berbelanja di Ononan Batik.</p>
            <div className="admin-receipt-actions admin-print-hide">
              <button className="admin-action-button" type="button" onClick={() => window.print()}>Cetak / Simpan PDF</button>
              <button className="admin-outline-button" type="button" onClick={() => setReceipt(null)}>Tutup nota</button>
            </div>
          </section>
        )}
      </section>
    </main>
  )
}
