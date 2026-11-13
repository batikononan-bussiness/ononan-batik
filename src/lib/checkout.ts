import { supabase } from './supabaseClient'

export type OnlinePaymentMethod = 'bank_transfer'

export type CreateOnlineOrderInput = {
  items: Array<{ variant_id: string; size_id?: string | null; quantity: number }>
  customer_name: string
  customer_phone: string
  customer_address: string
  payment_method: OnlinePaymentMethod
  notes: string | null
}

export type CreatedOnlineOrder = {
  order_id: string
  order_number: string
  customer_access_token: string
  channel: 'online'
  payment_status: 'unpaid'
  fulfillment_status: 'awaiting_payment'
  subtotal: number | string
  shipping_cost: number | string
  total_amount: number | string
  shipping_note: string
  created_at: string
  stock_reserved_until: string | null
  line_count: number
  total_units: number
}

export async function createOnlineOrder(input: CreateOnlineOrderInput): Promise<{
  data: CreatedOnlineOrder | null
  error: string | null
}> {
  const { data, error } = await supabase.rpc('create_online_order', {
    p_items: input.items,
    p_customer_name: input.customer_name,
    p_customer_phone: input.customer_phone,
    p_customer_address: input.customer_address,
    p_payment_method: input.payment_method,
    p_notes: input.notes,
  })

  if (error) return { data: null, error: error.message }
  if (
    !data ||
    typeof data !== 'object' ||
    !('order_number' in data) ||
    !('customer_access_token' in data) ||
    !('stock_reserved_until' in data)
  ) {
    return {
      data: null,
      error: 'Pesanan belum berhasil dibuat. Respons database tidak lengkap.',
    }
  }

  return { data: data as CreatedOnlineOrder, error: null }
}
