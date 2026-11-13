import { useState, type FormEvent } from 'react'
import { supabase } from '../../lib/supabaseClient'
import { showAppConfirm } from '../../lib/showAppConfirm'
import type { CatalogSize } from '../../lib/catalog'
import './AdminVariantSizes.css'

type Props = {
  variantId: string
  variantName: string
  sizes: CatalogSize[]
  legacyStockQuantity: number
  onChanged: () => void
}

export default function AdminVariantSizes({ variantId, variantName, sizes, legacyStockQuantity, onChanged }: Props) {
  const [newSizeLabel, setNewSizeLabel] = useState('')
  const [restockValues, setRestockValues] = useState<Record<string, string>>({})
  const [restockNotes, setRestockNotes] = useState<Record<string, string>>({})
  const [busySizeId, setBusySizeId] = useState<string | null>(null)
  const [savingNew, setSavingNew] = useState(false)
  const [legacyTargetSizeId, setLegacyTargetSizeId] = useState('')
  const [legacyTransferQuantity, setLegacyTransferQuantity] = useState('')
  const [transferringLegacy, setTransferringLegacy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  const activeSizes = sizes.filter((size) => size.is_active)
  const inactiveSizes = sizes.filter((size) => !size.is_active)

  async function addSize(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const label = newSizeLabel.trim()
    if (!label || label.length > 40) {
      setError('Nama ukuran wajib diisi dan maksimal 40 karakter.')
      return
    }
    if (sizes.some((size) => size.size_label.toLocaleLowerCase('id-ID') === label.toLocaleLowerCase('id-ID'))) {
      setError('Ukuran tersebut sudah terdaftar pada motif ini.')
      return
    }
    setSavingNew(true)
    setError('')
    setMessage('')
    try {
      const { error: insertError } = await supabase.from('product_variant_sizes').insert({
        variant_id: variantId,
        size_label: label,
        stock_quantity: 0,
        low_stock_threshold: 0,
        is_active: true,
        is_template_size: false,
        sort_order: sizes.length,
      })
      if (insertError) throw new Error(insertError.message)
      setNewSizeLabel('')
      setMessage(`Ukuran ${label} berhasil ditambahkan dengan stok awal 0.`)
      onChanged()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ukuran belum berhasil ditambahkan.')
    } finally {
      setSavingNew(false)
    }
  }

  async function transferLegacyStock() {
    const quantity = Number(legacyTransferQuantity)
    if (!legacyTargetSizeId) {
      setError('Pilih ukuran tujuan pemindahan stok lama.')
      return
    }
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > legacyStockQuantity) {
      setError(`Jumlah pemindahan harus 1 sampai ${legacyStockQuantity}.`)
      return
    }
    setTransferringLegacy(true)
    setError('')
    setMessage('')
    try {
      const { error: transferError } = await supabase.rpc('admin_transfer_legacy_stock_to_size', {
        p_variant_id: variantId,
        p_size_id: legacyTargetSizeId,
        p_quantity: quantity,
        p_note: 'Pemindahan stok motif lama ke stok ukuran',
      })
      if (transferError) throw new Error(transferError.message)
      setMessage(`${quantity} stok lama berhasil dipindahkan ke ukuran yang dipilih.`)
      setLegacyTransferQuantity('')
      onChanged()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Stok lama belum berhasil dipindahkan.')
    } finally {
      setTransferringLegacy(false)
    }
  }

  async function restock(size: CatalogSize) {
    const quantity = Number(restockValues[size.id] ?? '')
    const note = (restockNotes[size.id] ?? '').trim()
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100000) {
      setError(`Jumlah restock ukuran ${size.size_label} harus bilangan bulat 1–100.000.`)
      return
    }
    setBusySizeId(size.id)
    setError('')
    setMessage('')
    try {
      const { error: restockError } = await supabase.rpc('admin_restock_variant_size', {
        p_size_id: size.id,
        p_quantity: quantity,
        p_note: note || null,
      })
      if (restockError) throw new Error(restockError.message)
      setRestockValues((current) => ({ ...current, [size.id]: '' }))
      setRestockNotes((current) => ({ ...current, [size.id]: '' }))
      setMessage(`Stok ukuran ${size.size_label} berhasil ditambahkan.`)
      onChanged()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Stok ukuran belum berhasil diperbarui.')
    } finally {
      setBusySizeId(null)
    }
  }

  async function deactivate(size: CatalogSize) {
    const confirmed = await showAppConfirm({
      title: 'Nonaktifkan ukuran?',
      description: `Ukuran ${size.size_label} tidak akan dapat dipilih pelanggan. Riwayat stok dan pesanan tetap dipertahankan.`,
      tone: 'warning',
      icon: 'archive',
      confirmLabel: 'Nonaktifkan',
      cancelLabel: 'Batal',
    })
    if (!confirmed) return
    setBusySizeId(size.id)
    setError('')
    setMessage('')
    try {
      const { error: updateError } = await supabase.from('product_variant_sizes')
        .update({ is_active: false, updated_at: new Date().toISOString() })
        .eq('id', size.id)
      if (updateError) throw new Error(updateError.message)
      setMessage(`Ukuran ${size.size_label} dinonaktifkan.`)
      onChanged()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ukuran belum berhasil dinonaktifkan.')
    } finally {
      setBusySizeId(null)
    }
  }

  async function reactivate(size: CatalogSize) {
    setBusySizeId(size.id)
    setError('')
    setMessage('')
    try {
      const { error: updateError } = await supabase.from('product_variant_sizes')
        .update({ is_active: true, updated_at: new Date().toISOString() })
        .eq('id', size.id)
      if (updateError) throw new Error(updateError.message)
      setMessage(`Ukuran ${size.size_label} diaktifkan kembali.`)
      onChanged()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ukuran belum berhasil diaktifkan.')
    } finally {
      setBusySizeId(null)
    }
  }

  return (
    <section className="admin-size-manager" aria-label={`Pengaturan stok ukuran ${variantName}`}>
      <div className="admin-size-manager-heading">
        <div>
          <span className="admin-size-manager-eyebrow">INVENTARIS MOTIF</span>
          <strong>Stok per ukuran</strong>
          <p>Ukuran standar diwariskan dari produk. Stok tetap dicatat terpisah untuk motif ini.</p>
        </div>
        <span className="admin-size-count">{activeSizes.length} ukuran aktif</span>
      </div>

      {sizes.length > 0 && legacyStockQuantity > 0 && (
        <div className="admin-size-legacy-transfer">
          <div className="admin-size-legacy-copy">
            <strong>Stok lama belum dialokasikan: {legacyStockQuantity}</strong>
            <p>Stok ini belum termasuk stok ukuran. Pindahkan hanya sesuai jumlah fisik yang benar agar jumlah stok tidak bertambah ganda.</p>
          </div>
          <div className="admin-size-legacy-controls">
            <label>
              <span>Ukuran tujuan</span>
              <select value={legacyTargetSizeId} onChange={(event) => setLegacyTargetSizeId(event.target.value)} aria-label="Ukuran tujuan stok lama">
                <option value="">Pilih ukuran</option>
                {activeSizes.map((size) => <option key={size.id} value={size.id}>{size.size_label}</option>)}
              </select>
            </label>
            <label>
              <span>Jumlah dipindahkan</span>
              <input type="number" min="1" max={legacyStockQuantity} step="1" value={legacyTransferQuantity} onChange={(event) => setLegacyTransferQuantity(event.target.value)} placeholder={`Maks. ${legacyStockQuantity}`} aria-label="Jumlah stok lama yang dipindahkan" />
            </label>
            <button type="button" disabled={transferringLegacy || activeSizes.length === 0} onClick={() => void transferLegacyStock()}>{transferringLegacy ? 'Memindahkan…' : 'Pindahkan stok'}</button>
          </div>
        </div>
      )}

      {activeSizes.length > 0 ? (
        <div className="admin-size-list">
          {activeSizes.map((size) => (
            <article className="admin-size-row" key={size.id}>
              <div className="admin-size-row-heading">
                <div className="admin-size-name-group">
                  <strong className="admin-size-label">{size.size_label}</strong>
                  <span className={`admin-size-stock-status ${size.stock_quantity > 0 ? 'has-stock' : 'no-stock'}`}>
                    {size.stock_quantity > 0 ? `${size.stock_quantity} tersedia` : 'Stok habis'}
                  </span>
                </div>
                <span className={`admin-size-origin ${size.is_template_size ? 'is-standard' : 'is-custom'}`}>
                  {size.is_template_size ? 'Ukuran standar produk' : 'Khusus motif'}
                </span>
              </div>
              <div className="admin-size-restock-controls">
                <label>
                  <span>Tambah stok</span>
                  <input
                    type="number"
                    min="1"
                    max="100000"
                    step="1"
                    value={restockValues[size.id] ?? ''}
                    onChange={(event) => setRestockValues((current) => ({ ...current, [size.id]: event.target.value }))}
                    placeholder="Jumlah"
                    aria-label={`Jumlah restock ukuran ${size.size_label}`}
                  />
                </label>
                <label>
                  <span>Catatan (opsional)</span>
                  <input
                    value={restockNotes[size.id] ?? ''}
                    onChange={(event) => setRestockNotes((current) => ({ ...current, [size.id]: event.target.value }))}
                    maxLength={200}
                    placeholder="Contoh: stok produksi baru"
                    aria-label={`Catatan restock ukuran ${size.size_label}`}
                  />
                </label>
              </div>
              <div className="admin-size-row-actions">
                <button type="button" className="admin-size-restock-button" disabled={busySizeId === size.id} onClick={() => void restock(size)}>
                  {busySizeId === size.id ? 'Menyimpan…' : 'Simpan restock'}
                </button>
                <button type="button" className="admin-size-deactivate-button" disabled={busySizeId === size.id} onClick={() => void deactivate(size)}>
                  Nonaktifkan ukuran
                </button>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="admin-size-empty-state">
          <strong>Belum ada pilihan ukuran aktif</strong>
          <p>Ukuran standar produk akan muncul di sini. Kamu juga bisa menambahkan ukuran khusus untuk motif ini.</p>
        </div>
      )}

      {inactiveSizes.length > 0 && (
        <div className="admin-size-inactive-list">
          <span>Ukuran nonaktif</span>
          {inactiveSizes.map((size) => (
            <button type="button" key={size.id} disabled={busySizeId === size.id} onClick={() => void reactivate(size)}>
              Aktifkan {size.size_label}
            </button>
          ))}
        </div>
      )}

      <form className="admin-size-add-form" onSubmit={addSize}>
        <div className="admin-size-add-copy">
          <strong>Tambah ukuran khusus motif</strong>
          <p>Gunakan hanya bila motif ini memiliki ukuran yang berbeda dari ukuran standar produk.</p>
        </div>
        <label>
          <span>Nama ukuran</span>
          <input value={newSizeLabel} onChange={(event) => setNewSizeLabel(event.target.value)} maxLength={40} placeholder="Contoh: 2,1 meter" />
        </label>
        <button type="submit" className="admin-size-add-button" disabled={savingNew}>{savingNew ? 'Menambahkan…' : 'Tambah ukuran khusus'}</button>
      </form>
      {error && <p className="admin-size-feedback is-error" role="alert">{error}</p>}
      {message && <p className="admin-size-feedback is-success" role="status">{message}</p>}
    </section>
  )
}
