import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabaseClient'
import ToggleSwitch from '../../components/ToggleSwitch'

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
          setFeedback({ kind: 'error', text: `Pengaturan jumlah terjual gagal dimuat: ${error.message}` })
        } else if (data) {
          const value = data.setting_value as unknown
          if (typeof value === 'boolean') setEnabled(value)
          else if (value && typeof value === 'object' && !Array.isArray(value)) {
            const savedEnabled = (value as Record<string, unknown>).enabled
            if (typeof savedEnabled === 'boolean') setEnabled(savedEnabled)
          }
        }
      } catch (error: unknown) {
        if (active) setFeedback({ kind: 'error', text: error instanceof Error ? error.message : 'Pengaturan jumlah terjual gagal dimuat.' })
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
      setFeedback({ kind: 'success', text: 'Pengaturan jumlah terjual berhasil disimpan. Muat ulang halaman pelanggan untuk melihat perubahan.' })
    } catch (error: unknown) {
      setFeedback({ kind: 'error', text: `Pengaturan jumlah terjual belum tersimpan: ${error instanceof Error ? error.message : 'Terjadi kesalahan.'}` })
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="admin-settings-card">
      <p className="admin-eyebrow">TAMPILAN KATALOG</p>
      <h2>Tampilan Jumlah Terjual</h2>
      <p className="admin-settings-description">Atur apakah jumlah unit terjual ditampilkan kepada pelanggan pada katalog dan pilihan motif. Pengaturan ini hanya menyembunyikan atau menampilkan angka penjualan; perhitungan dan label Best Seller tetap berjalan otomatis.</p>
      {loading ? <p>Memuat pengaturan...</p> : (
        <>
          <div className="admin-best-seller-toggle-row">
            <ToggleSwitch
              label="Tampilkan jumlah terjual kepada pelanggan"
              description={enabled ? 'Aktif — pelanggan melihat jumlah unit terjual.' : 'Nonaktif — jumlah terjual disembunyikan dari pelanggan.'}
              checked={enabled}
              onChange={setEnabled}
            />
          </div>
          <div className="admin-settings-actions">
            <button className="admin-outline-button" type="button" onClick={() => void saveSetting()} disabled={saving}>{saving ? 'Menyimpan...' : 'Simpan pengaturan'}</button>
          </div>
        </>
      )}
      {feedback && <div className={`admin-settings-notice ${feedback.kind}`} role={feedback.kind === 'error' ? 'alert' : 'status'}>{feedback.text}</div>}
    </section>
  )
}
