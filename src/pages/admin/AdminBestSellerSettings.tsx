import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabaseClient'

export default function AdminBestSellerSettings({ userId }: { userId: string }) {
  const [enabled, setEnabled] = useState(true)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(null)

  useEffect(() => {
    let active = true
    async function loadSetting() {
      try {
        const { data, error } = await supabase.from('store_settings')
          .select('setting_value')
          .eq('setting_key', 'public_show_sold_count')
          .maybeSingle()
        if (!active) return
        if (error) {
          setFeedback({ kind: 'error', text: `Pengaturan Best Seller gagal dimuat: ${error.message}` })
        } else if (data) {
          const value = data.setting_value as unknown
          if (typeof value === 'boolean') setEnabled(value)
          else if (value && typeof value === 'object' && !Array.isArray(value)) {
            const savedEnabled = (value as Record<string, unknown>).enabled
            if (typeof savedEnabled === 'boolean') setEnabled(savedEnabled)
          }
        }
      } catch (error: unknown) {
        if (active) setFeedback({ kind: 'error', text: error instanceof Error ? error.message : 'Pengaturan gagal dimuat.' })
      } finally {
        if (active) setLoading(false)
      }
    }
    void loadSetting()
    return () => { active = false }
  }, [])

  async function saveSetting() {
    if (!userId) {
      setFeedback({ kind: 'error', text: 'Sesi admin tidak ditemukan. Silakan login ulang.' })
      return
    }
    setSaving(true)
    setFeedback(null)
    try {
      const updatedAt = new Date().toISOString()
      const { error } = await supabase.from('store_settings').upsert([
        {
          setting_key: 'public_show_sold_count',
          setting_value: enabled,
          is_public: true,
          updated_by: userId,
          updated_at: updatedAt,
        },
      ], { onConflict: 'setting_key' })
      if (error) throw new Error(error.message)
      setFeedback({ kind: 'success', text: 'Pengaturan Best Seller berhasil disimpan. Muat ulang halaman pelanggan untuk melihat perubahan.' })
    } catch (error: unknown) {
      setFeedback({ kind: 'error', text: `Pengaturan belum tersimpan: ${error instanceof Error ? error.message : 'Terjadi kesalahan.'}` })
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="admin-settings-card">
      <p className="admin-eyebrow">TAMPILAN KATALOG</p>
      <h2>Pengaturan Best Seller</h2>
      <p className="admin-settings-description">Atur apakah jumlah terjual ingin ditampilkan kepada pelanggan. Jumlah motif yang diberi label BEST SELLER diatur secara terpisah pada masing-masing produk melalui menu Produk & Stok. Halaman Best Seller utama tetap menampilkan satu motif terlaris untuk setiap produk.</p>
      {loading ? <p>Memuat pengaturan...</p> : (
        <>
          <label className="admin-best-seller-toggle-row">
            <span><strong>Tampilkan jumlah terjual kepada pelanggan</strong><small>{enabled ? 'Aktif — pelanggan melihat jumlah unit terjual.' : 'Nonaktif — jumlah terjual disembunyikan dari pelanggan.'}</small></span>
            <input type="checkbox" checked={enabled} onChange={(event) => setEnabled(event.target.checked)} />
          </label>
          <div className="admin-settings-actions">
            <button className="admin-outline-button" type="button" onClick={() => void saveSetting()} disabled={saving}>{saving ? 'Menyimpan...' : 'Simpan pengaturan'}</button>
          </div>
        </>
      )}
      {feedback && <div className={`admin-settings-notice ${feedback.kind}`} role={feedback.kind === 'error' ? 'alert' : 'status'}>{feedback.text}</div>}
    </section>
  )
}
