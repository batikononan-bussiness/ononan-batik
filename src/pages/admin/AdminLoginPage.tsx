
import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { supabase } from '../../lib/supabaseClient'
import TurnstileChallenge from '../../components/TurnstileChallenge'
import './Admin.css'

export default function AdminLoginPage() {
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [captchaToken, setCaptchaToken] = useState('')
  const [captchaResetKey, setCaptchaResetKey] = useState(0)
  const turnstileSiteKey = (import.meta.env.VITE_TURNSTILE_SITE_KEY ?? '').trim()

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    if (turnstileSiteKey && !captchaToken) {
      setError('Selesaikan verifikasi keamanan terlebih dahulu.')
      return
    }
    if (email.trim().length > 254 || password.length > 1024) {
      setError('Email atau password tidak valid.')
      return
    }
    setLoading(true)

    try {
      const { data, error: loginError } =
        await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
          ...(captchaToken ? { options: { captchaToken } } : {}),
        })

      if (loginError || !data.user) {
        const statusCode = Number((loginError as { status?: number } | null)?.status ?? 0)
        const message = loginError?.message.toLowerCase() ?? ''
        if (statusCode === 429 || message.includes('rate limit') || message.includes('too many requests')) {
          setError('Terlalu banyak percobaan masuk. Tunggu beberapa menit sebelum mencoba kembali.')
        } else if (message.includes('captcha')) {
          setError('Verifikasi keamanan kedaluwarsa atau tidak valid. Silakan ulangi verifikasi.')
        } else {
          setError('Email atau password tidak valid.')
        }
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
      if (turnstileSiteKey) {
        setCaptchaToken('')
        setCaptchaResetKey((current) => current + 1)
      }
    }
  }

  return (
    <main className="admin-login-layout">
      <section className="admin-login-form-side">
        <Link to="/" className="admin-login-brand">
          <img
            className="admin-login-logo-image"
            src="/images/ononan-batik-logo.png"
            alt="Logo Ononan Batik"
          />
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


            {turnstileSiteKey && (
              <div className="admin-login-captcha">
                <TurnstileChallenge
                  siteKey={turnstileSiteKey}
                  resetKey={captchaResetKey}
                  onToken={setCaptchaToken}
                />
                <p>Verifikasi ini membantu mencegah percobaan masuk otomatis oleh bot.</p>
              </div>
            )}

            {error && (
              <p className="admin-login-error" role="alert">
                {error}
              </p>
            )}

            <button
              type="submit"
              className="admin-login-submit"
              disabled={loading || (Boolean(turnstileSiteKey) && !captchaToken)}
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
        </div>
      </aside>
    </main>
  )
}
