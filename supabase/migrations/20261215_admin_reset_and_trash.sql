-- ============================================================================
-- Ononan Batik — Migrasi Fitur Reset Data Laporan/Transaksi & Menu Sampah
-- ============================================================================
-- Cara pakai:
--   1. Buka Supabase Dashboard -> SQL Editor -> New Query
--   2. Salin seluruh isi file ini dan klik "Run"
--   3. Muat ulang halaman Pengaturan Admin di website
--
-- Catatan keamanan:
--   * Tabel produk, kategori, varian, ukuran, stok aktual, dan foto produk
--     TIDAK PERNAH disentuh atau dihapus oleh migrasi maupun fungsi ini.
--   * Semua data yang di-reset dipindahkan terlebih dahulu ke tabel
--     public.admin_trash_batches sehingga bisa dipulihkan kapan saja.
-- ============================================================================

-- 1. Tabel Sampah (Trash) untuk menyimpan arsip batch hasil reset
CREATE TABLE IF NOT EXISTS public.admin_trash_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  scope text NOT NULL CHECK (scope IN ('all', 'online', 'offline', 'reviews_only')),
  include_stock_movements boolean NOT NULL DEFAULT false,
  note text,
  counts jsonb NOT NULL DEFAULT '{}'::jsonb,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_by uuid REFERENCES public.admin_profiles(user_id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  restored_at timestamptz,
  restored_by uuid REFERENCES public.admin_profiles(user_id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_admin_trash_batches_active_created
  ON public.admin_trash_batches (created_at DESC)
  WHERE restored_at IS NULL;

COMMENT ON TABLE public.admin_trash_batches IS
  'Menyimpan arsip data transaksi/laporan yang di-reset admin agar dapat dipulihkan dari menu Sampah. Produk dan stok aktual tidak ikut di-reset.';

ALTER TABLE public.admin_trash_batches ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "admins read trash batches" ON public.admin_trash_batches;
CREATE POLICY "admins read trash batches"
  ON public.admin_trash_batches
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.admin_profiles ap
      WHERE ap.user_id = auth.uid()
        AND ap.is_active = true
        AND ap.role IN ('owner', 'admin')
    )
  );

GRANT SELECT ON TABLE public.admin_trash_batches TO authenticated;
GRANT ALL ON TABLE public.admin_trash_batches TO service_role;


-- 2. RPC: Reset data laporan/transaksi dan pindahkan ke Sampah
CREATE OR REPLACE FUNCTION public.admin_reset_sales_data(
  p_scope text DEFAULT 'all',
  p_include_stock_movements boolean DEFAULT false,
  p_note text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_scope text := lower(coalesce(trim(p_scope), 'all'));
  v_note text := nullif(left(trim(coalesce(p_note, '')), 300), '');
  v_order_ids uuid[] := '{}'::uuid[];
  v_orders jsonb := '[]'::jsonb;
  v_items jsonb := '[]'::jsonb;
  v_payments jsonb := '[]'::jsonb;
  v_history jsonb := '[]'::jsonb;
  v_reviews jsonb := '[]'::jsonb;
  v_movements jsonb := '[]'::jsonb;
  v_counts jsonb;
  v_total_rows integer := 0;
  v_batch_id uuid;
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM public.admin_profiles ap
    WHERE ap.user_id = v_caller
      AND ap.is_active = true
      AND ap.role IN ('owner', 'admin')
  ) THEN
    RAISE EXCEPTION 'Reset data hanya dapat dilakukan oleh admin aktif.' USING errcode = '42501';
  END IF;

  IF v_scope NOT IN ('all', 'online', 'offline', 'reviews_only') THEN
    RAISE EXCEPTION 'Cakupan reset tidak valid. Gunakan: all, online, offline, atau reviews_only.' USING errcode = '22023';
  END IF;

  IF v_scope = 'reviews_only' THEN
    SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.created_at ASC), '[]'::jsonb)
    INTO v_reviews
    FROM public.order_reviews r;

    v_total_rows := jsonb_array_length(v_reviews);
    IF v_total_rows = 0 THEN
      RETURN jsonb_build_object(
        'empty', true,
        'message', 'Tidak ada data ulasan pelanggan untuk di-reset.'
      );
    END IF;

    v_counts := jsonb_build_object(
      'orders', 0,
      'order_items', 0,
      'payments', 0,
      'order_status_history', 0,
      'order_reviews', jsonb_array_length(v_reviews),
      'stock_movements', 0
    );

    INSERT INTO public.admin_trash_batches (
      scope, include_stock_movements, note, counts, payload, created_by
    ) VALUES (
      v_scope,
      false,
      v_note,
      v_counts,
      jsonb_build_object(
        'orders', '[]'::jsonb,
        'order_items', '[]'::jsonb,
        'payments', '[]'::jsonb,
        'order_status_history', '[]'::jsonb,
        'order_reviews', v_reviews,
        'stock_movements', '[]'::jsonb
      ),
      v_caller
    )
    RETURNING id INTO v_batch_id;

    DELETE FROM public.order_reviews;

    RETURN jsonb_build_object(
      'empty', false,
      'batch_id', v_batch_id,
      'scope', v_scope,
      'counts', v_counts,
      'message', 'Data ulasan pelanggan berhasil di-reset dan dipindahkan ke menu Sampah.'
    );
  END IF;

  -- Kumpulkan ID pesanan sesuai cakupan (all / online / offline)
  SELECT coalesce(array_agg(o.id), '{}'::uuid[])
  INTO v_order_ids
  FROM public.orders o
  WHERE v_scope = 'all' OR o.channel = v_scope;

  -- Snapshot seluruh baris terkait (100% kolom lewat to_jsonb)
  SELECT coalesce(jsonb_agg(to_jsonb(o) ORDER BY o.created_at ASC), '[]'::jsonb)
  INTO v_orders
  FROM public.orders o
  WHERE o.id = ANY(v_order_ids);

  SELECT coalesce(jsonb_agg(to_jsonb(oi) ORDER BY oi.created_at ASC), '[]'::jsonb)
  INTO v_items
  FROM public.order_items oi
  WHERE oi.order_id = ANY(v_order_ids);

  SELECT coalesce(jsonb_agg(to_jsonb(py) ORDER BY py.created_at ASC), '[]'::jsonb)
  INTO v_payments
  FROM public.payments py
  WHERE py.order_id = ANY(v_order_ids);

  SELECT coalesce(jsonb_agg(to_jsonb(osh) ORDER BY osh.created_at ASC), '[]'::jsonb)
  INTO v_history
  FROM public.order_status_history osh
  WHERE osh.order_id = ANY(v_order_ids);

  SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.created_at ASC), '[]'::jsonb)
  INTO v_reviews
  FROM public.order_reviews r
  WHERE r.order_id = ANY(v_order_ids);

  IF coalesce(p_include_stock_movements, false) THEN
    IF v_scope = 'all' THEN
      SELECT coalesce(jsonb_agg(to_jsonb(sm) ORDER BY sm.created_at ASC), '[]'::jsonb)
      INTO v_movements
      FROM public.stock_movements sm;
    ELSE
      SELECT coalesce(jsonb_agg(to_jsonb(sm) ORDER BY sm.created_at ASC), '[]'::jsonb)
      INTO v_movements
      FROM public.stock_movements sm
      WHERE sm.related_order_id = ANY(v_order_ids);
    END IF;
  END IF;

  v_total_rows :=
    jsonb_array_length(v_orders)
    + jsonb_array_length(v_reviews)
    + jsonb_array_length(v_movements);

  IF v_total_rows = 0 THEN
    RETURN jsonb_build_object(
      'empty', true,
      'message', 'Tidak ada data transaksi atau laporan pada cakupan yang dipilih untuk di-reset.'
    );
  END IF;

  v_counts := jsonb_build_object(
    'orders', jsonb_array_length(v_orders),
    'order_items', jsonb_array_length(v_items),
    'payments', jsonb_array_length(v_payments),
    'order_status_history', jsonb_array_length(v_history),
    'order_reviews', jsonb_array_length(v_reviews),
    'stock_movements', jsonb_array_length(v_movements)
  );

  INSERT INTO public.admin_trash_batches (
    scope, include_stock_movements, note, counts, payload, created_by
  ) VALUES (
    v_scope,
    coalesce(p_include_stock_movements, false),
    v_note,
    v_counts,
    jsonb_build_object(
      'orders', v_orders,
      'order_items', v_items,
      'payments', v_payments,
      'order_status_history', v_history,
      'order_reviews', v_reviews,
      'stock_movements', v_movements
    ),
    v_caller
  )
  RETURNING id INTO v_batch_id;

  -- Hapus dalam urutan child -> parent agar constraint ON DELETE RESTRICT aman.
  -- Tabel products, categories, product_variants, product_variant_sizes, dan product_images TIDAK disentuh.
  IF array_length(v_order_ids, 1) IS NOT NULL THEN
    DELETE FROM public.order_reviews WHERE order_id = ANY(v_order_ids);
    DELETE FROM public.payments WHERE order_id = ANY(v_order_ids);
    DELETE FROM public.order_status_history WHERE order_id = ANY(v_order_ids);
    DELETE FROM public.order_items WHERE order_id = ANY(v_order_ids);
  END IF;

  IF coalesce(p_include_stock_movements, false) THEN
    IF v_scope = 'all' THEN
      DELETE FROM public.stock_movements;
    ELSIF array_length(v_order_ids, 1) IS NOT NULL THEN
      DELETE FROM public.stock_movements WHERE related_order_id = ANY(v_order_ids);
    END IF;
  END IF;

  IF array_length(v_order_ids, 1) IS NOT NULL THEN
    DELETE FROM public.orders WHERE id = ANY(v_order_ids);
  END IF;

  RETURN jsonb_build_object(
    'empty', false,
    'batch_id', v_batch_id,
    'scope', v_scope,
    'counts', v_counts,
    'message', 'Data berhasil di-reset dan dipindahkan ke menu Sampah. Produk dan stok saat ini tetap aman.'
  );
END;
$$;


-- 3. RPC: Pulihkan 1 batch dari Sampah kembali ke database
CREATE OR REPLACE FUNCTION public.admin_restore_trash_batch(p_batch_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_batch public.admin_trash_batches%ROWTYPE;
  v_orders_json jsonb;
  v_items_json jsonb;
  v_payments_json jsonb;
  v_history_json jsonb;
  v_reviews_json jsonb;
  v_movements_json jsonb;
  v_has_variant_sizes boolean := false;
  v_orders_restored integer := 0;
  v_items_restored integer := 0;
  v_payments_restored integer := 0;
  v_history_restored integer := 0;
  v_reviews_restored integer := 0;
  v_movements_restored integer := 0;
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM public.admin_profiles ap
    WHERE ap.user_id = v_caller
      AND ap.is_active = true
      AND ap.role IN ('owner', 'admin')
  ) THEN
    RAISE EXCEPTION 'Pemulihan data hanya dapat dilakukan oleh admin aktif.' USING errcode = '42501';
  END IF;

  SELECT *
  INTO v_batch
  FROM public.admin_trash_batches
  WHERE id = p_batch_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Arsip sampah tidak ditemukan.' USING errcode = 'P0002';
  END IF;

  IF v_batch.restored_at IS NOT NULL THEN
    RAISE EXCEPTION 'Arsip sampah ini sudah pernah dipulihkan.' USING errcode = '22023';
  END IF;

  v_has_variant_sizes := to_regclass('public.product_variant_sizes') IS NOT NULL;

  -- 1) Pulihkan orders (null-kan created_by_admin bila akun admin sudah tidak ada)
  SELECT coalesce(jsonb_agg(
    CASE
      WHEN (elem->>'created_by_admin') IS NOT NULL
        AND NOT EXISTS (
          SELECT 1 FROM public.admin_profiles ap
          WHERE ap.user_id = (elem->>'created_by_admin')::uuid
        )
      THEN jsonb_set(elem, '{created_by_admin}', 'null'::jsonb)
      ELSE elem
    END
  ), '[]'::jsonb)
  INTO v_orders_json
  FROM jsonb_array_elements(coalesce(v_batch.payload->'orders', '[]'::jsonb)) AS elem;

  INSERT INTO public.orders
  SELECT *
  FROM jsonb_populate_recordset(null::public.orders, v_orders_json)
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS v_orders_restored = ROW_COUNT;

  -- 2) Pulihkan order_items (jaga snapshot; null-kan FK produk/varian/ukuran bila sudah dihapus)
  SELECT coalesce(jsonb_agg(step2), '[]'::jsonb)
  INTO v_items_json
  FROM (
    SELECT
      CASE
        WHEN (step1->>'variant_id') IS NOT NULL
          AND NOT EXISTS (
            SELECT 1 FROM public.product_variants pv
            WHERE pv.id = (step1->>'variant_id')::uuid
          )
        THEN jsonb_set(step1, '{variant_id}', 'null'::jsonb)
        ELSE step1
      END AS step2
    FROM (
      SELECT
        CASE
          WHEN (elem->>'product_id') IS NOT NULL
            AND NOT EXISTS (
              SELECT 1 FROM public.products p
              WHERE p.id = (elem->>'product_id')::uuid
            )
          THEN jsonb_set(elem, '{product_id}', 'null'::jsonb)
          ELSE elem
        END AS step1
      FROM jsonb_array_elements(coalesce(v_batch.payload->'order_items', '[]'::jsonb)) AS elem
      WHERE EXISTS (
        SELECT 1 FROM public.orders parent_order
        WHERE parent_order.id = (elem->>'order_id')::uuid
      )
    ) s1
  ) s2;

  IF v_has_variant_sizes AND jsonb_array_length(v_items_json) > 0 THEN
    EXECUTE $sql$
      SELECT coalesce(jsonb_agg(
        CASE
          WHEN elem ? 'variant_size_id'
            AND (elem->>'variant_size_id') IS NOT NULL
            AND NOT EXISTS (
              SELECT 1 FROM public.product_variant_sizes pvs
              WHERE pvs.id = (elem->>'variant_size_id')::uuid
            )
          THEN jsonb_set(elem, '{variant_size_id}', 'null'::jsonb)
          ELSE elem
        END
      ), '[]'::jsonb)
      FROM jsonb_array_elements($1) AS elem
    $sql$
    INTO v_items_json
    USING v_items_json;
  END IF;

  INSERT INTO public.order_items
  SELECT *
  FROM jsonb_populate_recordset(null::public.order_items, v_items_json)
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS v_items_restored = ROW_COUNT;

  -- 3) Pulihkan payments
  SELECT coalesce(jsonb_agg(
    CASE
      WHEN (elem->>'verified_by') IS NOT NULL
        AND NOT EXISTS (
          SELECT 1 FROM public.admin_profiles ap
          WHERE ap.user_id = (elem->>'verified_by')::uuid
        )
      THEN jsonb_set(elem, '{verified_by}', 'null'::jsonb)
      ELSE elem
    END
  ), '[]'::jsonb)
  INTO v_payments_json
  FROM jsonb_array_elements(coalesce(v_batch.payload->'payments', '[]'::jsonb)) AS elem
  WHERE EXISTS (
    SELECT 1 FROM public.orders parent_order
    WHERE parent_order.id = (elem->>'order_id')::uuid
  );

  INSERT INTO public.payments
  SELECT *
  FROM jsonb_populate_recordset(null::public.payments, v_payments_json)
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS v_payments_restored = ROW_COUNT;

  -- 4) Pulihkan order_status_history
  SELECT coalesce(jsonb_agg(
    CASE
      WHEN (elem->>'changed_by') IS NOT NULL
        AND NOT EXISTS (
          SELECT 1 FROM public.admin_profiles ap
          WHERE ap.user_id = (elem->>'changed_by')::uuid
        )
      THEN jsonb_set(elem, '{changed_by}', 'null'::jsonb)
      ELSE elem
    END
  ), '[]'::jsonb)
  INTO v_history_json
  FROM jsonb_array_elements(coalesce(v_batch.payload->'order_status_history', '[]'::jsonb)) AS elem
  WHERE EXISTS (
    SELECT 1 FROM public.orders parent_order
    WHERE parent_order.id = (elem->>'order_id')::uuid
  );

  INSERT INTO public.order_status_history
  SELECT *
  FROM jsonb_populate_recordset(null::public.order_status_history, v_history_json)
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS v_history_restored = ROW_COUNT;

  -- 5) Pulihkan order_reviews
  SELECT coalesce(jsonb_agg(elem), '[]'::jsonb)
  INTO v_reviews_json
  FROM jsonb_array_elements(coalesce(v_batch.payload->'order_reviews', '[]'::jsonb)) AS elem
  WHERE EXISTS (
    SELECT 1 FROM public.orders parent_order
    WHERE parent_order.id = (elem->>'order_id')::uuid
  );

  INSERT INTO public.order_reviews
  SELECT *
  FROM jsonb_populate_recordset(null::public.order_reviews, v_reviews_json)
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS v_reviews_restored = ROW_COUNT;

  -- 6) Pulihkan stock_movements (jika ikut di-reset)
  SELECT coalesce(jsonb_agg(step3), '[]'::jsonb)
  INTO v_movements_json
  FROM (
    SELECT
      CASE
        WHEN (step2->>'performed_by') IS NOT NULL
          AND NOT EXISTS (
            SELECT 1 FROM public.admin_profiles ap
            WHERE ap.user_id = (step2->>'performed_by')::uuid
          )
        THEN jsonb_set(step2, '{performed_by}', 'null'::jsonb)
        ELSE step2
      END AS step3
    FROM (
      SELECT
        CASE
          WHEN (step1->>'related_order_id') IS NOT NULL
            AND NOT EXISTS (
              SELECT 1 FROM public.orders parent_order
              WHERE parent_order.id = (step1->>'related_order_id')::uuid
            )
          THEN jsonb_set(step1, '{related_order_id}', 'null'::jsonb)
          ELSE step1
        END AS step2
      FROM (
        SELECT
          CASE
            WHEN (elem->>'variant_id') IS NOT NULL
              AND NOT EXISTS (
                SELECT 1 FROM public.product_variants pv
                WHERE pv.id = (elem->>'variant_id')::uuid
              )
            THEN jsonb_set(elem, '{variant_id}', 'null'::jsonb)
            ELSE elem
          END AS step1
        FROM jsonb_array_elements(coalesce(v_batch.payload->'stock_movements', '[]'::jsonb)) AS elem
      ) s1
    ) s2
  ) s3;

  IF v_has_variant_sizes AND jsonb_array_length(v_movements_json) > 0 THEN
    EXECUTE $sql$
      SELECT coalesce(jsonb_agg(
        CASE
          WHEN elem ? 'variant_size_id'
            AND (elem->>'variant_size_id') IS NOT NULL
            AND NOT EXISTS (
              SELECT 1 FROM public.product_variant_sizes pvs
              WHERE pvs.id = (elem->>'variant_size_id')::uuid
            )
          THEN jsonb_set(elem, '{variant_size_id}', 'null'::jsonb)
          ELSE elem
        END
      ), '[]'::jsonb)
      FROM jsonb_array_elements($1) AS elem
    $sql$
    INTO v_movements_json
    USING v_movements_json;
  END IF;

  INSERT INTO public.stock_movements
  SELECT *
  FROM jsonb_populate_recordset(null::public.stock_movements, v_movements_json)
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS v_movements_restored = ROW_COUNT;

  -- Tandai batch sudah dipulihkan dan kosongkan payload agar hemat ruang database
  UPDATE public.admin_trash_batches
  SET
    restored_at = now(),
    restored_by = v_caller,
    payload = '{}'::jsonb
  WHERE id = p_batch_id;

  RETURN jsonb_build_object(
    'batch_id', p_batch_id,
    'orders_restored', v_orders_restored,
    'order_items_restored', v_items_restored,
    'payments_restored', v_payments_restored,
    'order_status_history_restored', v_history_restored,
    'order_reviews_restored', v_reviews_restored,
    'stock_movements_restored', v_movements_restored,
    'stock_balances_changed', false,
    'message', 'Data berhasil dipulihkan dari menu Sampah. Stok produk saat ini tidak diubah.'
  );
END;
$$;


-- 4. RPC: Hapus permanen 1 batch dari menu Sampah
CREATE OR REPLACE FUNCTION public.admin_delete_trash_batch(p_batch_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_deleted integer := 0;
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM public.admin_profiles ap
    WHERE ap.user_id = v_caller
      AND ap.is_active = true
      AND ap.role IN ('owner', 'admin')
  ) THEN
    RAISE EXCEPTION 'Penghapusan permanen hanya dapat dilakukan oleh admin aktif.' USING errcode = '42501';
  END IF;

  DELETE FROM public.admin_trash_batches
  WHERE id = p_batch_id;
  GET DIAGNOSTICS v_deleted = ROW_COUNT;

  IF v_deleted = 0 THEN
    RAISE EXCEPTION 'Arsip sampah tidak ditemukan atau sudah dihapus.' USING errcode = 'P0002';
  END IF;

  RETURN jsonb_build_object(
    'batch_id', p_batch_id,
    'deleted', true,
    'message', 'Arsip sampah berhasil dihapus permanen dari database.'
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_reset_sales_data(text, boolean, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_restore_trash_batch(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_delete_trash_batch(uuid) TO authenticated;
