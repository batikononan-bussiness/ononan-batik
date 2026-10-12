import { supabase } from './supabaseClient'

export type OnlineOrderItem = {
  product_name: string
  variant_name: string | null
  sku: string | null
  unit_price: number | string
  quantity: number
  line_total: number | string
}

export type OnlineOrderStatus = {
  order_number: string
  created_at: string
  subtotal: number | string
  shipping_cost: number | string
  total_amount: number | string
  payment_method: 'bank_transfer' | 'qris'
  payment_status: 'unpaid' | 'proof_submitted' | 'paid' | 'rejected' | 'refunded'
  fulfillment_status: string
  stock_reserved_until: string | null
  stock_released_at: string | null
  shipping_confirmed_at: string | null
  payment_instructions: string | null
  items: OnlineOrderItem[]
  latest_payment: {
    method: string
    amount: number | string
    status: string
    created_at: string
    transaction_reference: string | null
  } | null
}

export async function fetchOnlineOrderStatus(
  orderNumber: string,
  accessToken: string,
): Promise<{ data: OnlineOrderStatus | null; error: string | null }> {
  const { data, error } = await supabase.rpc('get_online_order_status', {
    p_order_number: orderNumber,
    p_customer_access_token: accessToken,
  })
  if (error) return { data: null, error: error.message }
  if (!data || typeof data !== 'object' || !('order_number' in data) || !('items' in data)) {
    return { data: null, error: 'Respons status pesanan tidak lengkap.' }
  }
  return { data: data as OnlineOrderStatus, error: null }
}

export async function submitOnlinePaymentProof(input: {
  orderNumber: string
  accessToken: string
  file: File
  transactionReference: string | null
}): Promise<{ error: string | null }> {
  const allowedTypes: Record<string, string> = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'application/pdf': 'pdf',
  }
  const extension = allowedTypes[input.file.type]
  if (!extension) return { error: 'Format bukti harus JPG, PNG, WebP, atau PDF.' }
  if (input.file.size <= 0 || input.file.size > 5 * 1024 * 1024) {
    return { error: 'Ukuran file bukti maksimal 5 MB dan tidak boleh kosong.' }
  }
  if (!/^[0-9a-f-]{36}$/i.test(input.accessToken)) {
    return { error: 'Token akses pesanan tidak valid. Gunakan tautan pelacakan asli.' }
  }

  const storagePath = `${input.orderNumber}/${input.accessToken}/${crypto.randomUUID()}.${extension}`
  const { error: uploadError } = await supabase.storage
    .from('payment-proofs')
    .upload(storagePath, input.file, { contentType: input.file.type, upsert: false })
  if (uploadError) {
    return { error: `Upload bukti gagal: ${uploadError.message}` }
  }

  const { error: submitError } = await supabase.rpc('submit_online_payment_proof', {
    p_order_number: input.orderNumber,
    p_customer_access_token: input.accessToken,
    p_storage_path: storagePath,
    p_transaction_reference: input.transactionReference,
  })
  if (submitError) {
    // File tetap privat. Jika RPC gagal, object ini tidak dapat dilihat publik;
    // admin dapat membersihkannya saat audit Storage nanti.
    console.warn('File bukti sudah terunggah tetapi belum dicatat:', storagePath)
    return { error: `File belum tercatat sebagai bukti pembayaran: ${submitError.message}. Muat ulang status sebelum mencoba ulang.` }
  }
  return { error: null }
}
