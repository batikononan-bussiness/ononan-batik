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
  customer_name: string
  customer_phone: string | null
  customer_address: string | null
  notes: string | null
  rejection_reason: string | null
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

/** Membatalkan pesanan online yang masih menunggu konfirmasi admin. */
export async function cancelOnlineOrder(input: {
  orderNumber: string
  accessToken: string
}): Promise<{ error: string | null }> {
  if (!input.orderNumber.trim() || !/^[0-9a-f-]{36}$/i.test(input.accessToken)) {
    return { error: 'Tautan akses pesanan tidak valid.' }
  }
  const { error } = await supabase.rpc('cancel_online_order_by_customer', {
    p_order_number: input.orderNumber,
    p_customer_access_token: input.accessToken,
  })
  return { error: error?.message ?? null }
}
