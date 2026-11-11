import { useEffect, useState } from 'react'
import './OrderStatusNotification.css'

export type OrderStatusToastKind = 'paid' | 'rejected' | 'cancelled'

export type OrderStatusToastItem = {
  id: string
  orderNumber: string
  status: OrderStatusToastKind
}

type Props = {
  notification: OrderStatusToastItem
  onDismiss: (id: string) => void
}

const details: Record<OrderStatusToastKind, { title: string; message: string; symbol: string }> = {
  paid: {
    title: 'PESANAN LUNAS',
    message: 'Admin telah mengonfirmasi pesanan kamu. Silakan buka nota untuk melihat rincian terbaru.',
    symbol: '✓',
  },
  rejected: {
    title: 'PESANAN DITOLAK',
    message: 'Mohon maaf, admin belum dapat memproses pesanan ini. Buka detail pesanan untuk melihat alasannya.',
    symbol: '×',
  },
  cancelled: {
    title: 'PESANAN DIBATALKAN',
    message: 'Status pesanan kamu telah diperbarui menjadi dibatalkan.',
    symbol: '↶',
  },
}

export default function OrderStatusNotification({ notification, onDismiss }: Props) {
  const [leaving, setLeaving] = useState(false)
  const item = details[notification.status]

  useEffect(() => {
    const leaveTimer = window.setTimeout(() => setLeaving(true), 6500)
    const removeTimer = window.setTimeout(() => onDismiss(notification.id), 7000)
    return () => {
      window.clearTimeout(leaveTimer)
      window.clearTimeout(removeTimer)
    }
  }, [notification.id, onDismiss])

  return (
    <aside
      className={`order-update-toast order-update-toast--${notification.status}${leaving ? ' is-leaving' : ''}`}
      role="status"
      aria-live="polite"
      aria-atomic="true"
    >
      <span className="order-update-toast__symbol" aria-hidden="true">{item.symbol}</span>
      <div className="order-update-toast__content">
        <span className="order-update-toast__eyebrow">PEMBARUAN PESANAN</span>
        <strong>{item.title}</strong>
        <p>{item.message}</p>
        <small>{notification.orderNumber}</small>
      </div>
      <button className="order-update-toast__close" type="button" onClick={() => onDismiss(notification.id)} aria-label="Tutup notifikasi">×</button>
      <span className="order-update-toast__timer" aria-hidden="true" />
    </aside>
  )
}
