type EmptySearchKind = 'receipt' | 'product' | 'order'

type AdminEmptySearchStateProps = {
  kind: EmptySearchKind
  title: string
  description: string
  onClear?: () => void
  clearLabel?: string
}

export default function AdminEmptySearchState({
  kind,
  title,
  description,
  onClear,
  clearLabel = 'Hapus pencarian',
}: AdminEmptySearchStateProps) {
  return (
    <section className={`admin-context-empty admin-context-empty--${kind}`} role="status" aria-live="polite">
      <div className="admin-context-empty-art" aria-hidden="true">
        {kind === 'receipt' ? (
          <svg viewBox="0 0 190 142" fill="none">
            <path d="M56 18h58l23 23v78l-10-6-11 6-11-6-11 6-11-6-11 6-16-8V18Z" />
            <path d="M114 19v24h23M72 59h43M72 72h48M72 85h31" />
            <circle cx="127" cy="105" r="20" />
            <path d="m141 119 14 14" />
            <path d="M119 105h16M127 97v16" className="admin-context-empty-detail" />
          </svg>
        ) : kind === 'product' ? (
          <svg viewBox="0 0 190 142" fill="none">
            <path d="M91 22c0-8 5-13 12-13s12 5 12 12c0 6-4 9-12 12v8" />
            <path d="m27 83 76-39 72 39c7 4 5 12-3 12H31c-8 0-11-8-4-12Z" />
            <path d="M63 96v10m78-10v10" />
            <path d="M56 112h75" />
            <circle cx="135" cy="93" r="19" />
            <path d="m149 107 14 14" />
          </svg>
        ) : (
          <svg viewBox="0 0 190 142" fill="none">
            <path d="M42 46 94 20l53 26v65l-53 24-52-24V46Z" />
            <path d="m42 46 52 27 53-27M94 73v56M68 33l52 27" />
            <path d="M72 89h18m-18 12h14" />
            <circle cx="135" cy="103" r="20" />
            <path d="m149 117 14 14" />
          </svg>
        )}
      </div>
      <div className="admin-context-empty-content">
        <p className="admin-context-empty-kicker">
          {kind === 'receipt' ? 'RIWAYAT TRANSAKSI' : kind === 'product' ? 'DAFTAR PRODUK' : 'PESANAN TOKO'}
        </p>
        <h3>{title}</h3>
        <p>{description}</p>
        {onClear && (
          <button type="button" className="admin-outline-button admin-context-empty-clear" onClick={onClear}>
            {clearLabel}
          </button>
        )}
      </div>
    </section>
  )
}
