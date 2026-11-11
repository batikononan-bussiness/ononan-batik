import type { ReactNode } from 'react'
import './OrderStatusInline.css'

export type OrderStatusInlineKind = 'created' | 'pending' | 'paid' | 'rejected' | 'cancelled'

type Props = {
  status: OrderStatusInlineKind
  orderNumber?: string
  description: string
  children?: ReactNode
}

const content: Record<OrderStatusInlineKind, { title: string; symbol: string }> = {
  created: { title: 'PESANAN BERHASIL DIBUAT', symbol: '✓' },
  pending: { title: 'MENUNGGU KONFIRMASI ADMIN', symbol: '◷' },
  paid: { title: 'PESANAN LUNAS', symbol: '✓' },
  rejected: { title: 'PESANAN DITOLAK', symbol: '×' },
  cancelled: { title: 'PESANAN DIBATALKAN', symbol: '↶' },
}

export default function OrderStatusInline({ status, orderNumber, description, children }: Props) {
  const item = content[status]

  return (
    <section className={`order-status-inline order-status-inline--${status}`} role="status" aria-live="polite">
      <span className="order-status-inline__symbol" aria-hidden="true">{item.symbol}</span>
      <div className="order-status-inline__content">
        <p className="order-status-inline__eyebrow">STATUS PESANAN</p>
        <h2>{item.title}</h2>
        <p className="order-status-inline__description">{description}</p>
        {orderNumber ? <span className="order-status-inline__number">Nomor pesanan: {orderNumber}</span> : null}
      </div>
      {children ? <div className="order-status-inline__actions">{children}</div> : null}
    </section>
  )
}
