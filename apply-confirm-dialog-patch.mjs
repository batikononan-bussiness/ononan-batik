import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const projectRoot = process.cwd()
const sourceRoot = path.join(projectRoot, 'src')

const plans = [
  {
    file: 'src/App.tsx',
    importLine: "import { showAppConfirm } from './components/AppConfirmDialog'",
    replacements: [
      {
        before: '    if (!window.confirm(`Batalkan pesanan ${order.order_number}? Tindakan ini tidak dapat dibatalkan dan stok yang masih direservasi akan dikembalikan.`)) return',
        after: [
          '    const confirmed = await showAppConfirm({',
          "      title: 'Batalkan pesanan?',",
          '      description: `Pesanan ${order.order_number} akan dibatalkan. Tindakan ini tidak dapat dibatalkan.`,',
          "      details: 'Stok yang masih direservasi akan dikembalikan.',",
          "      confirmLabel: 'Batalkan pesanan',",
          "      cancelLabel: 'Jangan batalkan',",
          "      tone: 'danger',",
          "      icon: 'package',",
          '    })',
          '    if (!confirmed) return',
        ].join('\n'),
      },
    ],
  },
  {
    file: 'src/pages/admin/AdminSettingsPage.tsx',
    importLine: "import { showAppConfirm } from '../../components/AppConfirmDialog'",
    replacements: [
      {
        before: [
          '      const confirmed = window.confirm(',
          '        `Pulihkan ${rowCount.toLocaleString(\'id-ID\')} catatan dari backup ${exportedAt}?\\n\\nPemulihan hanya menambahkan catatan yang belum ada berdasarkan ID. Data yang sudah ada tidak ditimpa dan tidak dihapus. Jumlah stok saat ini tidak diubah. Lanjutkan?`,',
          '      )',
          '      if (!confirmed) return',
        ].join('\n'),
        after: [
          '      const confirmed = await showAppConfirm({',
          "        title: 'Pulihkan data dari backup?',",
          '        description: `Backup ${exportedAt} berisi ${rowCount.toLocaleString(\'id-ID\')} catatan yang akan dipulihkan.`,',
          "        details: 'Pemulihan hanya menambahkan catatan yang belum ada berdasarkan ID. Data yang sudah ada tidak ditimpa atau dihapus, dan jumlah stok saat ini tidak diubah.',",
          "        confirmLabel: 'Pulihkan data',",
          "        cancelLabel: 'Batal',",
          "        tone: 'warning',",
          "        icon: 'restore',",
          '      })',
          '      if (!confirmed) return',
        ].join('\n'),
      },
    ],
  },
  {
    file: 'src/pages/admin/AdminTransactionsPage.tsx',
    importLine: "import { showAppConfirm } from '../../components/AppConfirmDialog'",
    replacements: [
      {
        before: [
          '    const confirmed = window.confirm(',
          '      `Konfirmasi transaksi offline sebesar ${rupiah(cartTotal)}? Transaksi akan langsung dicatat sebagai LUNAS dan stok akan berkurang. Lanjutkan hanya jika pembayaran sudah diterima.`,',
          '    )',
          '    if (!confirmed) return',
        ].join('\n'),
        after: [
          '    const confirmed = await showAppConfirm({',
          "      title: 'Konfirmasi transaksi offline?',",
          '      description: `Transaksi sebesar ${rupiah(cartTotal)} akan dicatat sebagai LUNAS dan stok akan berkurang.`,',
          "      details: 'Lanjutkan hanya jika pembayaran dari pelanggan sudah benar-benar diterima.',",
          "      confirmLabel: 'Konfirmasi transaksi',",
          "      cancelLabel: 'Periksa kembali',",
          "      tone: 'success',",
          "      icon: 'receipt',",
          '    })',
          '    if (!confirmed) return',
        ].join('\n'),
      },
    ],
  },
  {
    file: 'src/pages/admin/AdminOnlineOrdersPage.tsx',
    importLine: "import { showAppConfirm } from '../../components/AppConfirmDialog'",
    replacements: [
      {
        before: [
          '    const confirmed = window.confirm(',
          '      `Konfirmasi pesanan ${order.order_number}?\\n\\nProduk: ${rupiah(order.subtotal)}\\nOngkos kirim: ${rupiah(cost)}\\nTotal: ${rupiah(finalTotal)}\\n\\nTindakan ini menandai pembayaran sebagai LUNAS berdasarkan konfirmasi WhatsApp dan mengubah status menjadi barang sedang diantar. Pastikan pembayaran sudah benar-benar diterima.`,',
          '    )',
          '    if (!confirmed) return',
        ].join('\n'),
        after: [
          '    const confirmed = await showAppConfirm({',
          "      title: 'Konfirmasi pesanan?',",
          '      description: `Pesanan ${order.order_number} akan ditandai LUNAS dan statusnya menjadi barang sedang diantar.`,',
          '      details: [',
          '        `Subtotal produk: ${rupiah(order.subtotal)}`,',
          '        `Ongkos kirim: ${rupiah(cost)}`,',
          '        `Total pembayaran: ${rupiah(finalTotal)}`,',
          "        'Pastikan pembayaran sudah benar-benar diterima sebelum melanjutkan.',",
          '      ],',
          "      confirmLabel: 'Konfirmasi pesanan',",
          "      cancelLabel: 'Periksa kembali',",
          "      tone: 'success',",
          "      icon: 'truck',",
          '    })',
          '    if (!confirmed) return',
        ].join('\n'),
      },
      {
        before: '    if (!window.confirm(`Tolak pesanan ${order.order_number}?\\n\\nAlasan: ${reason}\\n\\nStok reservasi akan dikembalikan dan pesanan tidak dihitung sebagai penjualan.`)) return',
        after: [
          '    const confirmed = await showAppConfirm({',
          "      title: 'Tolak pesanan?',",
          '      description: `Pesanan ${order.order_number} akan ditolak.`,',
          '      details: [',
          '        `Alasan penolakan: ${reason}`,',
          "        'Stok reservasi akan dikembalikan dan pesanan tidak dihitung sebagai penjualan.',",
          '      ],',
          "      confirmLabel: 'Tolak pesanan',",
          "      cancelLabel: 'Batal',",
          "      tone: 'danger',",
          "      icon: 'alert',",
          '    })',
          '    if (!confirmed) return',
        ].join('\n'),
      },
    ],
  },
  {
    file: 'src/pages/admin/AdminProductsStockPage.tsx',
    importLine: "import { showAppConfirm } from '../../components/AppConfirmDialog'",
    replacements: [
      {
        before: [
          '    const confirmed = window.confirm(',
          '      `Sembunyikan "${product.name}" dari katalog pelanggan?\\n\\nProduk tidak dihapus permanen. Riwayat transaksi, detail penjualan, dan pergerakan stok tetap disimpan. Produk dapat diaktifkan lagi lewat Edit Produk.`,',
          '    )',
          '    if (!confirmed) return',
        ].join('\n'),
        after: [
          '    const confirmed = await showAppConfirm({',
          "      title: 'Sembunyikan produk dari katalog?',",
          '      description: `Produk "${product.name}" tidak akan ditampilkan kepada pelanggan.`,',
          "      details: 'Produk tidak dihapus permanen. Riwayat transaksi, detail penjualan, dan pergerakan stok tetap disimpan. Produk dapat diaktifkan kembali melalui Edit Produk.',",
          "      confirmLabel: 'Sembunyikan produk',",
          "      cancelLabel: 'Batal',",
          "      tone: 'warning',",
          "      icon: 'archive',",
          '    })',
          '    if (!confirmed) return',
        ].join('\n'),
      },
      {
        before: [
          '    const confirmed = window.confirm(',
          '      `Hapus foto ini dari produk "${product.name}"? Tindakan ini tidak dapat dibatalkan.`,',
          '    )',
          '    if (!confirmed) return',
        ].join('\n'),
        after: [
          '    const confirmed = await showAppConfirm({',
          "      title: 'Hapus foto produk?',",
          '      description: `Foto pada produk "${product.name}" akan dihapus.`,',
          "      details: 'Tindakan ini tidak dapat dibatalkan.',",
          "      confirmLabel: 'Hapus foto',",
          "      cancelLabel: 'Batal',",
          "      tone: 'danger',",
          "      icon: 'trash',",
          '    })',
          '    if (!confirmed) return',
        ].join('\n'),
      },
    ],
  },
  {
    file: 'src/pages/admin/AdminReportsPage.tsx',
    importLine: "import { showAppConfirm } from '../../components/AppConfirmDialog'",
    replacements: [
      {
        before: [
          '    const confirmed = window.confirm(',
          '      `Yakin ingin ${action} transaksi ${order.order_number} ${exclude ? \'dari\' : \'ke\'} laporan?\\n\\nData transaksi tidak dihapus. Perubahan akan memengaruhi omzet, jumlah transaksi, dan produk terlaris.`,',
          '    )',
          '    if (!confirmed) return',
        ].join('\n'),
        after: [
          '    const confirmed = await showAppConfirm({',
          "      title: exclude ? 'Keluarkan transaksi dari laporan?' : 'Masukkan kembali transaksi?',",
          '      description: `Tindakan ini akan ${action} transaksi ${order.order_number} ${exclude ? \'dari\' : \'ke\'} laporan.`,',
          "      details: 'Data transaksi tidak dihapus. Perubahan ini memengaruhi omzet, jumlah transaksi, dan produk terlaris.',",
          "      confirmLabel: exclude ? 'Keluarkan dari laporan' : 'Masukkan ke laporan',",
          "      cancelLabel: 'Batal',",
          "      tone: 'warning',",
          "      icon: 'receipt',",
          '    })',
          '    if (!confirmed) return',
        ].join('\n'),
      },
    ],
  },
]

const prepared = []
const errors = []

for (const plan of plans) {
  const fullPath = path.join(projectRoot, plan.file)
  if (!fs.existsSync(fullPath)) {
    errors.push(`File tidak ditemukan: ${plan.file}`)
    continue
  }

  let content = fs.readFileSync(fullPath, 'utf8')
  for (const [index, replacement] of plan.replacements.entries()) {
    const occurrences = content.split(replacement.before).length - 1
    if (occurrences !== 1) {
      errors.push(`${plan.file}: target perubahan ${index + 1} ditemukan ${occurrences} kali (seharusnya tepat 1).`)
      continue
    }
    content = content.replace(replacement.before, replacement.after)
  }

  if (!content.includes(plan.importLine)) {
    content = `${plan.importLine}\n${content}`
  }
  prepared.push({ file: plan.file, fullPath, content })
}

if (errors.length > 0 || prepared.length !== plans.length) {
  console.error('\nPatch dibatalkan. Tidak ada file project yang diubah karena struktur kode tidak cocok sepenuhnya.\n')
  for (const error of errors) console.error(`- ${error}`)
  console.error('\nKirim ZIP src terbaru agar patch bisa disesuaikan dengan kode project saat ini.')
  process.exit(1)
}

const timestamp = new Date().toISOString().replace(/[:.]/g, '-')
const backupRoot = path.resolve(projectRoot, '..', `${path.basename(projectRoot)}-confirm-dialog-backup-${timestamp}`)
fs.mkdirSync(backupRoot, { recursive: true })

for (const file of prepared) {
  const backupPath = path.join(backupRoot, file.file)
  fs.mkdirSync(path.dirname(backupPath), { recursive: true })
  fs.copyFileSync(file.fullPath, backupPath)
}

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url))
const componentSource = path.join(scriptDirectory, 'patch-files')
const destinationComponent = path.join(sourceRoot, 'components')
fs.mkdirSync(destinationComponent, { recursive: true })
for (const fileName of ['AppConfirmDialog.tsx', 'AppConfirmDialog.css']) {
  fs.copyFileSync(path.join(componentSource, fileName), path.join(destinationComponent, fileName))
}

for (const file of prepared) {
  fs.writeFileSync(file.fullPath, file.content, 'utf8')
}

console.log('Berhasil memasang dialog konfirmasi Ononan Batik.')
console.log(`Backup file lama: ${backupRoot}`)
console.log('\nFile yang diperbarui:')
for (const file of prepared) console.log(`- ${file.file}`)
console.log('\nFile baru:')
console.log('- src/components/AppConfirmDialog.tsx')
console.log('- src/components/AppConfirmDialog.css')
console.log('\nBerikutnya jalankan: npm run build')
