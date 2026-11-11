import type { ReactNode } from 'react'
import './OrderStatusExperience.css'

export type OrderExperienceStatus = 'created' | 'pending' | 'paid' | 'rejected' | 'cancelled'

type OrderStatusExperienceProps = {
  status: OrderExperienceStatus
  description?: string
  orderNumber?: string
  children?: ReactNode
}

const statusContent: Record<OrderExperienceStatus, { title: string; description: string; symbol: 'check' | 'cross' | 'cancel' | 'pending' }> = {
  created: {
    title: 'PESANAN BERHASIL DIBUAT',
    description: 'Silakan konfirmasi pesanan kepada admin melalui WhatsApp. Nota pesanan tersedia tepat di bawah ini.',
    symbol: 'check',
  },
  pending: {
    title: 'PESANAN MENUNGGU KONFIRMASI',
    description: 'Pesanan sudah berhasil dicatat. Silakan konfirmasi melalui WhatsApp dan tunggu admin menetapkan ongkos kirim serta total akhir.',
    symbol: 'pending',
  },
  paid: {
    title: 'PESANAN LUNAS',
    description: 'Terima kasih telah berbelanja di Ononan Batik. Pesanan kamu sudah dikonfirmasi admin.',
    symbol: 'check',
  },
  rejected: {
    title: 'PESANAN DITOLAK',
    description: 'Mohon maaf atas ketidaknyamanannya. Pesanan belum dapat kami proses. Silakan lihat alasan dari admin di bawah ini.',
    symbol: 'cross',
  },
  cancelled: {
    title: 'PESANAN DIBATALKAN',
    description: 'Pesanan ini sudah dibatalkan dan tidak lagi diproses. Terima kasih sudah memberi tahu kami.',
    symbol: 'cancel',
  },
}

function StatusSymbol({ symbol }: { symbol: 'check' | 'cross' | 'cancel' | 'pending' }) {
  if (symbol === 'check') {
    return <svg viewBox="0 0 64 64" aria-hidden="true"><path className="order-status-check-path" d="M15 33.5 26.5 45 50 19" /></svg>
  }
  if (symbol === 'cross') {
    return <svg viewBox="0 0 64 64" aria-hidden="true"><path className="order-status-cross-path" d="m20 20 24 24M44 20 20 44" /></svg>
  }
  if (symbol === 'pending') {
    return <svg viewBox="0 0 64 64" aria-hidden="true"><path className="order-status-pending-path" d="M32 10a22 22 0 1 0 22 22M32 19v14l10 6" /></svg>
  }
  return <svg viewBox="0 0 64 64" aria-hidden="true"><path className="order-status-cancel-path" d="M32 13v20l13 8M32 6a26 26 0 1 0 26 26" /></svg>
}

export default function OrderStatusExperience({ status, description, orderNumber, children }: OrderStatusExperienceProps) {
  const content = statusContent[status]
  return (
    <section className={`order-status-experience order-status-experience--${status}`} aria-label={content.title} role="status" aria-live="polite">
      <div className="order-status-experience__visual" aria-hidden="true">
        <span className="order-status-experience__ring order-status-experience__ring--outer" />
        <span className="order-status-experience__ring order-status-experience__ring--middle" />
        <span className="order-status-experience__ring order-status-experience__ring--inner">
          <StatusSymbol symbol={content.symbol} />
        </span>
      </div>
      <h2>{content.title}</h2>
      <p>{description || content.description}</p>
      {orderNumber && <span className="order-status-experience__number">Nomor pesanan: {orderNumber}</span>}
      {children ? <div className="order-status-experience__actions">{children}</div> : null}
    </section>
  )
}

export function OrderStatusLoading({ title = 'Memuat status pesanan', description = 'Sedang mengambil data pesanan. Tampilan akan muncul setelah server merespons.', compact = false }: { title?: string; description?: string; compact?: boolean }) {
  return (
    <section className={`order-status-loading${compact ? ' order-status-loading--compact' : ''}`} role="status" aria-live="polite">
      <span className="order-status-loading__spinner" aria-hidden="true" />
      <div>
        <strong>{title}</strong>
        <p>{description}</p>
      </div>
    </section>
  )
}
