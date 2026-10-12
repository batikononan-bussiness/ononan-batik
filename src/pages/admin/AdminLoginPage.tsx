
import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { supabase } from '../../lib/supabaseClient'
import './Admin.css'

export default function AdminLoginPage() {
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setLoading(true)

    try {
      const { data, error: loginError } =
        await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        })

      if (loginError || !data.user) {
        setError('Email atau password tidak valid.')
        return
      }

      const { data: profile, error: profileError } = await supabase
        .from('admin_profiles')
        .select('display_name, role, is_active')
        .eq('user_id', data.user.id)
        .maybeSingle()

      if (
        profileError ||
        !profile ||
        !profile.is_active ||
        !['owner', 'admin'].includes(profile.role)
      ) {
        await supabase.auth.signOut()
        setError('Akun ini tidak memiliki akses admin Ononan Batik.')
        return
      }

      navigate('/admin/dashboard', { replace: true })
    } catch {
      setError('Tidak dapat menghubungi server. Coba kembali.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="admin-login-layout">
      <section className="admin-login-form-side">
        <Link to="/" className="admin-login-brand">
          <span className="admin-logo-placeholder">LOGO</span>
          <span>ONONAN <strong>BATIK</strong></span>
        </Link>

        <div className="admin-login-card">
          <p className="admin-eyebrow">AREA ADMINISTRASI</p>
          <h1>Selamat datang kembali.</h1>
          <p className="admin-login-description">
            Masuk untuk mengelola produk, stok, pesanan, dan laporan
            penjualan Ononan Batik.
          </p>

          <form onSubmit={handleSubmit} className="admin-login-form">
            <label htmlFor="admin-email">Email admin</label>
            <input
              id="admin-email"
              type="email"
              autoComplete="username"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="Masukkan email admin"
              required
            />

            <label htmlFor="admin-password">Password</label>
            <input
              id="admin-password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="Masukkan password"
              required
            />

            {error && (
              <p className="admin-login-error" role="alert">
                {error}
              </p>
            )}

            <button
              type="submit"
              className="admin-login-submit"
              disabled={loading}
            >
              {loading ? 'Memeriksa akun...' : 'Masuk ke Dashboard'}
              {!loading && <span aria-hidden="true">→</span>}
            </button>
          </form>

          <p className="admin-login-note">
            Akses khusus admin terdaftar. Pendaftaran akun tidak tersedia
            melalui halaman ini.
          </p>

          <Link to="/" className="admin-back-link">
            ← Kembali ke website
          </Link>
        </div>
      </section>

      <aside
        className="admin-login-art"
        aria-label="Area background login yang dapat dikustomisasi"
      >
        <div className="admin-login-art-label">
          <span className="admin-eyebrow">ONONAN BATIK</span>
          <h2>Merawat tradisi, mengelola usaha dengan lebih baik.</h2>
          <p>
            Area background khusus untuk foto pilihan Ononan Batik.
            Gambar dapat ditambahkan nanti.
          </p>
        </div>
        <span className="admin-art-caption">AREA BACKGROUND LOGIN</span>
      </aside>
    </main>
  )
}
