import { useEffect, useState } from 'react'
import { getProductImageUrl } from '../../lib/catalog'
import { fetchBestSellerStats, getTopBestSellerProducts, type BestSellerProduct } from '../../lib/bestSellers'
import '../../BestSeller.css'

export default function AdminBestSellersPanel() {
  const [products, setProducts] = useState<BestSellerProduct[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let active = true
    fetchBestSellerStats().then((result) => {
      if (!active) return
      if (result.error) {
        setError(result.error)
        setProducts([])
      } else {
        setError('')
        setProducts(getTopBestSellerProducts(result.stats))
      }
      setLoading(false)
    }).catch((reason: unknown) => {
      if (!active) return
      setError(reason instanceof Error ? reason.message : 'Data best seller tidak dapat dimuat.')
      setProducts([])
      setLoading(false)
    })
    return () => { active = false }
  }, [reloadKey])

  function handleReload() {
    setLoading(true)
    setError('')
    setReloadKey((key) => key + 1)
  }

  return (
    <section className="admin-report-panel admin-best-seller-panel">
      <div className="admin-report-panel-heading">
        <div>
          <h2>Best Seller Keseluruhan</h2>
          <p>TOP 3 produk berdasarkan seluruh penjualan valid, beserta motif terlaris tiap produk.</p>
        </div>
        <button className="admin-outline-button" type="button" onClick={handleReload} disabled={loading}>
          {loading ? 'Memuat...' : 'Muat ulang'}
        </button>
      </div>
      {loading ? <p className="admin-best-seller-loading">Memuat data best seller...</p> : error ? (
        <div className="admin-data-warning" role="alert">Data belum dapat dimuat: {error}. Periksa apakah SQL best seller sudah dijalankan.</div>
      ) : products.length === 0 ? (
        <div className="admin-report-empty">Belum ada penjualan valid untuk menentukan best seller.</div>
      ) : (
        <div className="admin-best-seller-list">
          {products.map((product, index) => {
            const productPhoto = product.product_image_path || product.topVariant?.variant_image_path
            return (
              <article className="admin-best-seller-row" key={product.product_id}>
                {productPhoto ? <img className="admin-best-seller-product-image" src={getProductImageUrl(productPhoto)} alt={product.product_name} /> : <div className="admin-best-seller-product-image" aria-label="Foto produk belum tersedia" />}
                <div>
                  <h3>{index + 1}. {product.product_name}</h3>
                  <p>Total terjual: <strong>{product.product_total_sold.toLocaleString('id-ID')} unit</strong></p>
                  {product.topVariant ? (
                    <div className="admin-best-seller-motif-line">
                      {product.topVariant.variant_image_path ? <img src={getProductImageUrl(product.topVariant.variant_image_path)} alt={`Foto ${product.topVariant.variant_name}`} /> : null}
                      <div><strong>Motif terlaris: {product.topVariant.variant_name}</strong><br /><span>{product.topVariant.variant_total_sold.toLocaleString('id-ID')} unit terjual</span></div>
                    </div>
                  ) : <p>Motif terlaris belum tersedia.</p>}
                </div>
              </article>
            )
          })}
        </div>
      )}
      <p className="admin-report-footnote">Hanya transaksi lunas, tidak dibatalkan, sudah diakui penjualannya, dan tidak dikecualikan dari laporan yang dihitung. Angka di admin tetap tampil meski disembunyikan dari pelanggan.</p>
    </section>
  )
}
