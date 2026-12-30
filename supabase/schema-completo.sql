-- ====================================================================
-- PEÇAFÁCIL PRO - SCHEMA COMPLETO (COMPATIBILIDADE TOTAL SUPABASE)
-- ====================================================================

-- 1. TIPO CUSTOMIZADO APP_ROLE
DO $$ BEGIN
  CREATE TYPE public.app_role AS ENUM ('admin', 'vendedor', 'caixa', 'estoque');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

-- 2. FUNÇÃO DE TIMESTAMP UPDATED_AT + SCHEMA PRIVADO PARA ROLES
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA private TO authenticated;

-- 3. PROFILES
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  nome TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Perfil visivel pelo proprio usuario" ON public.profiles;
CREATE POLICY "Perfil visivel pelo proprio usuario" ON public.profiles FOR SELECT TO authenticated USING ((SELECT auth.uid()) = id);

DROP POLICY IF EXISTS "Usuario atualiza proprio perfil" ON public.profiles;
CREATE POLICY "Usuario atualiza proprio perfil" ON public.profiles FOR UPDATE TO authenticated USING ((SELECT auth.uid()) = id) WITH CHECK ((SELECT auth.uid()) = id);

-- 4. USER_ROLES
CREATE TABLE IF NOT EXISTS public.user_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role public.app_role NOT NULL DEFAULT 'vendedor',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT user_roles_user_id_role_key UNIQUE (user_id, role)
);

ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION private.has_role(_user_id UUID, _role public.app_role)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role
  );
$$;

REVOKE ALL ON FUNCTION private.has_role(UUID, public.app_role) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.has_role(UUID, public.app_role) TO authenticated;

DROP POLICY IF EXISTS "Admins gerenciam roles" ON public.user_roles;
DROP POLICY IF EXISTS "Usuario ve proprio role" ON public.user_roles;
CREATE POLICY "Usuario ou admin ve roles" ON public.user_roles FOR SELECT TO authenticated USING ((SELECT auth.uid()) = user_id OR (SELECT private.has_role((SELECT auth.uid()), 'admin'::public.app_role)));
CREATE POLICY "Admins inserem roles" ON public.user_roles FOR INSERT TO authenticated WITH CHECK ((SELECT private.has_role((SELECT auth.uid()), 'admin'::public.app_role)));
CREATE POLICY "Admins atualizam roles" ON public.user_roles FOR UPDATE TO authenticated USING ((SELECT private.has_role((SELECT auth.uid()), 'admin'::public.app_role))) WITH CHECK ((SELECT private.has_role((SELECT auth.uid()), 'admin'::public.app_role)));
CREATE POLICY "Admins removem roles" ON public.user_roles FOR DELETE TO authenticated USING ((SELECT private.has_role((SELECT auth.uid()), 'admin'::public.app_role)));

-- TRIGGER AUTOMÁTICO: O primeiro usuário criado torna-se Administrador; demais usuários apenas via admin
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  is_first_user BOOLEAN;
  is_admin_created BOOLEAN;
BEGIN
  SELECT NOT EXISTS (SELECT 1 FROM public.user_roles) INTO is_first_user;
  is_admin_created :=
    COALESCE((NEW.raw_app_meta_data->>'created_by_admin')::boolean, false)
    OR (NEW.email_confirmed_at IS NOT NULL);

  IF NOT is_first_user AND NOT is_admin_created THEN
    RAISE EXCEPTION 'Cadastro externo desativado. Solicite seu acesso ao administrador.';
  END IF;

  INSERT INTO public.profiles (id, nome)
  VALUES (NEW.id, COALESCE(NEW.raw_user_meta_data->>'nome', split_part(NEW.email, '@', 1)))
  ON CONFLICT (id) DO NOTHING;

  IF is_first_user THEN
    INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'admin')
    ON CONFLICT (user_id, role) DO NOTHING;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 5. PRODUTOS
CREATE TABLE IF NOT EXISTS public.produtos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo TEXT NOT NULL UNIQUE,
  codigo_fabrica TEXT DEFAULT '',
  codigo_interno TEXT DEFAULT '',
  nome TEXT NOT NULL,
  marca TEXT NOT NULL DEFAULT '',
  aplicacao TEXT NOT NULL DEFAULT '',
  ncm TEXT NOT NULL DEFAULT '',
  preco_venda NUMERIC(12,2) NOT NULL DEFAULT 0,
  markup_percentual NUMERIC NOT NULL DEFAULT 0,
  estoque_minimo INTEGER NOT NULL DEFAULT 0,
  estoque_total INTEGER NOT NULL DEFAULT 0,
  categoria TEXT NOT NULL DEFAULT 'Outros',
  tipo_veiculo TEXT DEFAULT '',
  icms_percentual NUMERIC DEFAULT 0,
  ipi_percentual NUMERIC DEFAULT 0,
  pis_percentual NUMERIC DEFAULT 0,
  cofins_percentual NUMERIC DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.produtos ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Autenticados leem produtos" ON public.produtos;
CREATE POLICY "Autenticados leem produtos" ON public.produtos FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Admins gerenciam produtos" ON public.produtos;
CREATE POLICY "Admins inserem produtos" ON public.produtos FOR INSERT TO authenticated WITH CHECK ((SELECT private.has_role((SELECT auth.uid()), 'admin'::public.app_role)));
CREATE POLICY "Admins atualizam produtos" ON public.produtos FOR UPDATE TO authenticated USING ((SELECT private.has_role((SELECT auth.uid()), 'admin'::public.app_role))) WITH CHECK ((SELECT private.has_role((SELECT auth.uid()), 'admin'::public.app_role)));
CREATE POLICY "Admins removem produtos" ON public.produtos FOR DELETE TO authenticated USING ((SELECT private.has_role((SELECT auth.uid()), 'admin'::public.app_role)));

-- 6. LOTES (FIFO)
CREATE TABLE IF NOT EXISTS public.lotes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  produto_id UUID NOT NULL REFERENCES public.produtos(id) ON DELETE CASCADE,
  fornecedor TEXT NOT NULL DEFAULT '',
  preco_custo NUMERIC(12,2) NOT NULL DEFAULT 0,
  quantidade INTEGER NOT NULL DEFAULT 0,
  data_entrada DATE NOT NULL DEFAULT CURRENT_DATE,
  nfe_chave TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.lotes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Autenticados leem lotes" ON public.lotes;
CREATE POLICY "Autenticados leem lotes" ON public.lotes FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Admins gerenciam lotes" ON public.lotes;
CREATE POLICY "Admins inserem lotes" ON public.lotes FOR INSERT TO authenticated WITH CHECK ((SELECT private.has_role((SELECT auth.uid()), 'admin'::public.app_role)));
CREATE POLICY "Admins atualizam lotes" ON public.lotes FOR UPDATE TO authenticated USING ((SELECT private.has_role((SELECT auth.uid()), 'admin'::public.app_role))) WITH CHECK ((SELECT private.has_role((SELECT auth.uid()), 'admin'::public.app_role)));
CREATE POLICY "Admins removem lotes" ON public.lotes FOR DELETE TO authenticated USING ((SELECT private.has_role((SELECT auth.uid()), 'admin'::public.app_role)));

CREATE OR REPLACE FUNCTION public.decrement_stock(pid UUID, qty INTEGER)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_restante INTEGER;
  v_abater INTEGER;
  v_lote RECORD;
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'Autenticacao obrigatoria';
  END IF;
  IF qty IS NULL OR qty <= 0 THEN
    RAISE EXCEPTION 'Quantidade invalida';
  END IF;

  PERFORM 1 FROM public.produtos WHERE id = pid FOR UPDATE;

  v_restante := qty;
  FOR v_lote IN
    SELECT id, quantidade
    FROM public.lotes
    WHERE produto_id = pid AND quantidade > 0
    ORDER BY data_entrada ASC, created_at ASC, id ASC
    FOR UPDATE
  LOOP
    EXIT WHEN v_restante <= 0;
    v_abater := LEAST(v_lote.quantidade, v_restante);
    UPDATE public.lotes
    SET quantidade = quantidade - v_abater
    WHERE id = v_lote.id;
    v_restante := v_restante - v_abater;
  END LOOP;

  UPDATE public.produtos
  SET estoque_total = GREATEST(0, estoque_total - qty),
      updated_at = now()
  WHERE id = pid;
END;
$$;

REVOKE ALL ON FUNCTION public.decrement_stock(UUID, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.decrement_stock(UUID, INTEGER) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.finalizar_orcamento_venda(
  p_orcamento_id UUID,
  p_forma_pagamento TEXT,
  p_cliente_id UUID DEFAULT NULL,
  p_cliente_nome TEXT DEFAULT NULL,
  p_observacoes TEXT DEFAULT NULL,
  p_permitir_estoque_negativo BOOLEAN DEFAULT false
)
RETURNS TABLE (venda_id UUID, numero TEXT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID;
  v_orc public.orcamentos%ROWTYPE;
  v_item RECORD;
  v_lote RECORD;
  v_next_num INTEGER;
  v_numero TEXT;
  v_venda_id UUID;
  v_cli_id UUID;
  v_cli_nome TEXT;
  v_estoque_atual INTEGER;
  v_prod_nome TEXT;
  v_restante INTEGER;
  v_abater INTEGER;
  v_item_count INTEGER;
BEGIN
  v_uid := (SELECT auth.uid());
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Autenticacao obrigatoria.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = v_uid AND role IN ('admin', 'vendedor', 'caixa')
  ) THEN
    RAISE EXCEPTION 'Sem permissao para finalizar vendas.';
  END IF;

  SELECT * INTO v_orc
  FROM public.orcamentos
  WHERE id = p_orcamento_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Orcamento nao encontrado.';
  END IF;

  IF v_orc.status = 'finalizado' THEN
    RAISE EXCEPTION 'Este orcamento ja foi finalizado.';
  END IF;

  SELECT count(*)::int INTO v_item_count
  FROM public.itens_orcamento
  WHERE orcamento_id = p_orcamento_id;

  IF v_item_count = 0 THEN
    RAISE EXCEPTION 'Orcamento sem itens para finalizar.';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('public.vendas.numero'));

  SELECT COALESCE(MAX(substring(v.numero FROM '(\d+)$')::int), 0) + 1
  INTO v_next_num
  FROM public.vendas v
  WHERE v.numero ~ '^VDA-\d+$';

  v_numero := 'VDA-' || lpad(v_next_num::text, 4, '0');

  v_cli_id := COALESCE(p_cliente_id, v_orc.cliente_id);
  IF v_cli_id = '00000000-0000-0000-0000-000000000001'::uuid THEN
    v_cli_id := NULL;
  END IF;
  v_cli_nome := COALESCE(NULLIF(trim(p_cliente_nome), ''), NULLIF(trim(v_orc.cliente_nome), ''), 'Consumidor Final (Balcao)');

  IF p_cliente_nome IS NOT NULL OR p_observacoes IS NOT NULL THEN
    UPDATE public.orcamentos
    SET cliente_id = v_cli_id,
        cliente_nome = v_cli_nome,
        observacoes = COALESCE(p_observacoes, observacoes),
        status = 'finalizado',
        updated_at = now()
    WHERE id = p_orcamento_id;
  ELSE
    UPDATE public.orcamentos
    SET status = 'finalizado',
        updated_at = now()
    WHERE id = p_orcamento_id;
  END IF;

  INSERT INTO public.vendas (
    orcamento_id, numero, cliente_id, cliente_nome, total,
    forma_pagamento, frete_transportadora, frete_valor, created_by
  )
  VALUES (
    p_orcamento_id,
    v_numero,
    v_cli_id,
    v_cli_nome,
    v_orc.total,
    COALESCE(NULLIF(trim(p_forma_pagamento), ''), 'Dinheiro'),
    COALESCE(v_orc.frete_transportadora, ''),
    COALESCE(v_orc.frete_valor, 0),
    v_uid
  )
  RETURNING id INTO v_venda_id;

  INSERT INTO public.itens_venda (
    venda_id, produto_id, produto_nome, produto_codigo,
    produto_codigo_fabrica, produto_codigo_interno, produto_marca,
    quantidade, preco_unitario, subtotal
  )
  SELECT
    v_venda_id, io.produto_id, io.produto_nome, io.produto_codigo,
    COALESCE(io.produto_codigo_fabrica, ''), COALESCE(io.produto_codigo_interno, ''), COALESCE(io.produto_marca, ''),
    io.quantidade, io.preco_unitario, io.subtotal
  FROM public.itens_orcamento io
  WHERE io.orcamento_id = p_orcamento_id
  ORDER BY io.id;

  FOR v_item IN
    SELECT io.produto_id, SUM(io.quantidade)::int AS total_qty, MIN(io.produto_nome) AS produto_nome
    FROM public.itens_orcamento io
    WHERE io.orcamento_id = p_orcamento_id AND io.produto_id IS NOT NULL AND io.quantidade > 0
    GROUP BY io.produto_id
    ORDER BY io.produto_id
  LOOP
    SELECT p.estoque_total, p.nome
    INTO v_estoque_atual, v_prod_nome
    FROM public.produtos p
    WHERE p.id = v_item.produto_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Produto nao encontrado: %', v_item.produto_nome;
    END IF;

    IF NOT p_permitir_estoque_negativo AND v_estoque_atual < v_item.total_qty THEN
      RAISE EXCEPTION 'Estoque insuficiente para % (disponivel: %, solicitado: %).', v_prod_nome, v_estoque_atual, v_item.total_qty;
    END IF;

    v_restante := v_item.total_qty;
    FOR v_lote IN
      SELECT l.id, l.quantidade
      FROM public.lotes l
      WHERE l.produto_id = v_item.produto_id AND l.quantidade > 0
      ORDER BY l.data_entrada ASC, l.created_at ASC, l.id ASC
      FOR UPDATE
    LOOP
      EXIT WHEN v_restante <= 0;
      v_abater := LEAST(v_lote.quantidade, v_restante);
      UPDATE public.lotes
      SET quantidade = quantidade - v_abater
      WHERE id = v_lote.id;
      v_restante := v_restante - v_abater;
    END LOOP;

    UPDATE public.produtos
    SET estoque_total = GREATEST(0, estoque_total - v_item.total_qty),
        updated_at = now()
    WHERE id = v_item.produto_id;
  END LOOP;

  RETURN QUERY SELECT v_venda_id, v_numero;
END;
$$;

REVOKE ALL ON FUNCTION public.finalizar_orcamento_venda(UUID, TEXT, UUID, TEXT, TEXT, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.finalizar_orcamento_venda(UUID, TEXT, UUID, TEXT, TEXT, BOOLEAN) TO authenticated, service_role;

-- 7. NFE_IMPORTADAS
CREATE TABLE IF NOT EXISTS public.nfe_importadas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  chave_acesso TEXT NOT NULL UNIQUE,
  numero TEXT NOT NULL,
  serie TEXT NOT NULL DEFAULT '',
  emitente_cnpj TEXT NOT NULL,
  emitente_nome TEXT NOT NULL DEFAULT '',
  destinatario_cnpj TEXT,
  data_emissao DATE NOT NULL,
  valor_total NUMERIC(12,2) NOT NULL DEFAULT 0,
  tipo TEXT NOT NULL DEFAULT 'entrada',
  status TEXT NOT NULL DEFAULT 'processada',
  xml_raw TEXT,
  imported_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.nfe_importadas ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Autenticados leem nfe" ON public.nfe_importadas;
CREATE POLICY "Autenticados leem nfe" ON public.nfe_importadas FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Autenticados inserem nfe" ON public.nfe_importadas;
CREATE POLICY "Autenticados inserem nfe" ON public.nfe_importadas FOR INSERT TO authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "Admins gerenciam nfe" ON public.nfe_importadas;
CREATE POLICY "Admins atualizam nfe" ON public.nfe_importadas FOR UPDATE TO authenticated USING ((SELECT private.has_role((SELECT auth.uid()), 'admin'::public.app_role))) WITH CHECK ((SELECT private.has_role((SELECT auth.uid()), 'admin'::public.app_role)));
CREATE POLICY "Admins removem nfe" ON public.nfe_importadas FOR DELETE TO authenticated USING ((SELECT private.has_role((SELECT auth.uid()), 'admin'::public.app_role)));

-- 8. CLIENTES
CREATE TABLE IF NOT EXISTS public.clientes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nome TEXT NOT NULL,
  cpf_cnpj TEXT NOT NULL DEFAULT '',
  telefone TEXT NOT NULL DEFAULT '',
  whatsapp TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  cep TEXT NOT NULL DEFAULT '',
  rua TEXT NOT NULL DEFAULT '',
  numero TEXT NOT NULL DEFAULT '',
  bairro TEXT NOT NULL DEFAULT '',
  cidade TEXT NOT NULL DEFAULT '',
  uf TEXT NOT NULL DEFAULT '',
  endereco TEXT NOT NULL DEFAULT '',
  observacoes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.clientes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Autenticados gerenciam clientes" ON public.clientes;
CREATE POLICY "Autenticados gerenciam clientes" ON public.clientes FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- 9. CONFIGURACOES
CREATE TABLE IF NOT EXISTS public.configuracoes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  chave TEXT NOT NULL UNIQUE,
  valor TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.configuracoes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Autenticados leem configuracoes" ON public.configuracoes;
CREATE POLICY "Autenticados leem configuracoes" ON public.configuracoes FOR SELECT TO authenticated USING (
  (
    chave NOT ILIKE '%senha%'
    AND chave NOT ILIKE '%token%'
    AND chave NOT ILIKE '%secret%'
    AND chave NOT ILIKE '%api_key%'
  )
  OR (SELECT private.has_role((SELECT auth.uid()), 'admin'::public.app_role))
);

DROP POLICY IF EXISTS "Admins gerenciam configuracoes" ON public.configuracoes;
CREATE POLICY "Admins inserem configuracoes" ON public.configuracoes FOR INSERT TO authenticated WITH CHECK ((SELECT private.has_role((SELECT auth.uid()), 'admin'::public.app_role)));
CREATE POLICY "Admins atualizam configuracoes" ON public.configuracoes FOR UPDATE TO authenticated USING ((SELECT private.has_role((SELECT auth.uid()), 'admin'::public.app_role))) WITH CHECK ((SELECT private.has_role((SELECT auth.uid()), 'admin'::public.app_role)));
CREATE POLICY "Admins removem configuracoes" ON public.configuracoes FOR DELETE TO authenticated USING ((SELECT private.has_role((SELECT auth.uid()), 'admin'::public.app_role)));

INSERT INTO public.configuracoes (chave, valor) VALUES
  ('empresa_nome', 'PeçaFácil AutoPeças'),
  ('empresa_cnpj', ''),
  ('empresa_ie', 'ISENTO'),
  ('empresa_endereco', ''),
  ('empresa_cidade', 'Campo Grande'),
  ('empresa_uf', 'MS'),
  ('empresa_cep', '79000-000'),
  ('empresa_telefone', ''),
  ('empresa_email', ''),
  ('markup_padrao', '30'),
  ('comissao_percentual', '5'),
  ('moeda', 'BRL'),
  ('icms_percentual', '17'),
  ('ipi_percentual', '0'),
  ('pis_percentual', '1.65'),
  ('cofins_percentual', '7.6'),
  ('infinitepay_habilitado', 'false'),
  ('mercadopago_habilitado', 'false'),
  ('nfe_ambiente', 'producao'),
  ('nfe_regime_tributario', '1'),
  ('nfe_serie', '1'),
  ('nfe_proximo_numero', '1'),
  ('nfe_natureza_operacao', 'Venda de mercadoria adquirida de terceiros'),
  ('nfe_cfop_padrao', '5102'),
  ('nfe_cfop_interestadual', '6102'),
  ('nfe_devolucao_cfop_estadual', '5411'),
  ('nfe_devolucao_cfop_interestadual', '6411'),
  ('nfe_devolucao_natureza_operacao', 'DEVOLUCAO DE COMPRA PARA COMERCIALIZACAO COM ST'),
  ('nfe_devolucao_csosn', '900'),
  ('nfe_devolucao_obs_padrao', 'Devolucao de compra referente a NF-e informada na chave referenciada.'),
  ('nfe_focus_token', '')
ON CONFLICT (chave) DO NOTHING;

-- 10. ORCAMENTOS
CREATE TABLE IF NOT EXISTS public.orcamentos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  numero TEXT NOT NULL,
  cliente_id UUID REFERENCES public.clientes(id) ON DELETE SET NULL,
  cliente_nome TEXT NOT NULL DEFAULT '',
  validade DATE,
  subtotal NUMERIC NOT NULL DEFAULT 0,
  desconto NUMERIC NOT NULL DEFAULT 0,
  total NUMERIC NOT NULL DEFAULT 0,
  frete_transportadora TEXT NOT NULL DEFAULT '',
  frete_valor NUMERIC NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pendente',
  observacoes TEXT NOT NULL DEFAULT '',
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.orcamentos ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Autenticados gerenciam orcamentos" ON public.orcamentos;
CREATE POLICY "Autenticados gerenciam orcamentos" ON public.orcamentos FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- 11. ITENS_ORCAMENTO
CREATE TABLE IF NOT EXISTS public.itens_orcamento (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  orcamento_id UUID REFERENCES public.orcamentos(id) ON DELETE CASCADE NOT NULL,
  produto_id UUID REFERENCES public.produtos(id) ON DELETE SET NULL,
  produto_nome TEXT NOT NULL DEFAULT '',
  produto_codigo TEXT NOT NULL DEFAULT '',
  produto_codigo_fabrica TEXT DEFAULT '',
  produto_codigo_interno TEXT DEFAULT '',
  produto_marca TEXT DEFAULT '',
  quantidade INTEGER NOT NULL DEFAULT 1,
  preco_unitario NUMERIC NOT NULL DEFAULT 0,
  subtotal NUMERIC NOT NULL DEFAULT 0
);

ALTER TABLE public.itens_orcamento ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Autenticados gerenciam itens_orcamento" ON public.itens_orcamento;
CREATE POLICY "Autenticados gerenciam itens_orcamento" ON public.itens_orcamento FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- 12. VENDAS
CREATE TABLE IF NOT EXISTS public.vendas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  orcamento_id UUID REFERENCES public.orcamentos(id) ON DELETE SET NULL,
  numero TEXT NOT NULL,
  cliente_id UUID REFERENCES public.clientes(id) ON DELETE SET NULL,
  cliente_nome TEXT NOT NULL DEFAULT '',
  total NUMERIC NOT NULL DEFAULT 0,
  forma_pagamento TEXT NOT NULL DEFAULT 'Dinheiro',
  frete_transportadora TEXT NOT NULL DEFAULT '',
  frete_valor NUMERIC NOT NULL DEFAULT 0,
  frete_modalidade INTEGER NOT NULL DEFAULT 9,
  frete_volumes INTEGER NOT NULL DEFAULT 0,
  frete_especie TEXT NOT NULL DEFAULT '',
  frete_peso_bruto NUMERIC(10,3) NOT NULL DEFAULT 0,
  frete_peso_liquido NUMERIC(10,3) NOT NULL DEFAULT 0,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.vendas ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Autenticados gerenciam vendas" ON public.vendas;
CREATE POLICY "Autenticados gerenciam vendas" ON public.vendas FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- 13. ITENS_VENDA
CREATE TABLE IF NOT EXISTS public.itens_venda (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  venda_id UUID REFERENCES public.vendas(id) ON DELETE CASCADE NOT NULL,
  produto_id UUID REFERENCES public.produtos(id) ON DELETE SET NULL,
  produto_nome TEXT NOT NULL DEFAULT '',
  produto_codigo TEXT NOT NULL DEFAULT '',
  produto_codigo_fabrica TEXT DEFAULT '',
  produto_codigo_interno TEXT DEFAULT '',
  produto_marca TEXT DEFAULT '',
  quantidade INTEGER NOT NULL DEFAULT 1,
  preco_unitario NUMERIC NOT NULL DEFAULT 0,
  subtotal NUMERIC NOT NULL DEFAULT 0
);

ALTER TABLE public.itens_venda ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Autenticados gerenciam itens_venda" ON public.itens_venda;
CREATE POLICY "Autenticados gerenciam itens_venda" ON public.itens_venda FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- 14. API_KEYS
CREATE TABLE IF NOT EXISTS public.api_keys (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nome TEXT NOT NULL,
  key_prefix TEXT NOT NULL,
  key_hash TEXT NOT NULL UNIQUE,
  escopos TEXT[] NOT NULL DEFAULT ARRAY['produtos:read','estoque:read'],
  ativo BOOLEAN NOT NULL DEFAULT true,
  last_used_at TIMESTAMPTZ,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.api_keys ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins gerenciam api_keys" ON public.api_keys;
CREATE POLICY "Admins gerenciam api_keys" ON public.api_keys FOR ALL TO authenticated USING ((SELECT private.has_role((SELECT auth.uid()), 'admin'::public.app_role))) WITH CHECK ((SELECT private.has_role((SELECT auth.uid()), 'admin'::public.app_role)));

-- 15. STORAGE BUCKET: CERTIFICADOS-A1
INSERT INTO storage.buckets (id, name, public)
VALUES ('certificados-a1', 'certificados-a1', false)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Admins gerenciam certificados A1" ON storage.objects;
CREATE POLICY "Admins gerenciam certificados A1"
ON storage.objects FOR ALL TO authenticated
USING (bucket_id = 'certificados-a1' AND private.has_role((SELECT auth.uid()), 'admin'::public.app_role))
WITH CHECK (bucket_id = 'certificados-a1' AND private.has_role((SELECT auth.uid()), 'admin'::public.app_role));

-- 16. INDICES DE PERFORMANCE (CHAVES ESTRANGEIRAS E CONSULTAS FREQUENTES)
CREATE INDEX IF NOT EXISTS idx_lotes_produto_id_created_at ON public.lotes (produto_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_lotes_nfe_chave ON public.lotes (nfe_chave) WHERE nfe_chave IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_itens_orcamento_orcamento_id ON public.itens_orcamento (orcamento_id);
CREATE INDEX IF NOT EXISTS idx_itens_orcamento_produto_id ON public.itens_orcamento (produto_id);
CREATE INDEX IF NOT EXISTS idx_itens_venda_venda_id ON public.itens_venda (venda_id);
CREATE INDEX IF NOT EXISTS idx_itens_venda_produto_id ON public.itens_venda (produto_id);
CREATE INDEX IF NOT EXISTS idx_orcamentos_cliente_id ON public.orcamentos (cliente_id);
CREATE INDEX IF NOT EXISTS idx_orcamentos_created_by ON public.orcamentos (created_by);
CREATE INDEX IF NOT EXISTS idx_orcamentos_created_at ON public.orcamentos (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_vendas_cliente_id ON public.vendas (cliente_id);
CREATE INDEX IF NOT EXISTS idx_vendas_orcamento_id ON public.vendas (orcamento_id);
CREATE INDEX IF NOT EXISTS idx_vendas_created_by ON public.vendas (created_by);
CREATE INDEX IF NOT EXISTS idx_vendas_created_at ON public.vendas (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_nfe_importadas_imported_by ON public.nfe_importadas (imported_by);
CREATE INDEX IF NOT EXISTS idx_nfe_importadas_tipo_data_emissao ON public.nfe_importadas (tipo, data_emissao DESC);
CREATE INDEX IF NOT EXISTS idx_api_keys_created_by ON public.api_keys (created_by);
CREATE INDEX IF NOT EXISTS idx_produtos_codigo_fabrica ON public.produtos (codigo_fabrica) WHERE codigo_fabrica IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_clientes_created_at ON public.clientes (created_at DESC);

-- 16.5. FINANCEIRO RELACIONAL (Contas a Pagar e Boletos de Clientes) + RLS
REVOKE EXECUTE ON FUNCTION public.decrement_stock(uuid, integer) FROM PUBLIC, anon, authenticated;

CREATE TABLE IF NOT EXISTS public.financeiro_contas_pagar (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tipo text NOT NULL CHECK (tipo IN ('compra', 'consumo')),
  categoria text NOT NULL,
  fornecedor text NOT NULL,
  numero_nota text NOT NULL DEFAULT '',
  nfe_chave text,
  descricao text NOT NULL,
  parcela_numero integer NOT NULL DEFAULT 1 CHECK (parcela_numero >= 1),
  parcela_total integer NOT NULL DEFAULT 1 CHECK (parcela_total >= 1),
  valor numeric(12,2) NOT NULL CHECK (valor >= 0),
  data_vencimento date NOT NULL,
  data_pagamento date,
  status text NOT NULL CHECK (status IN ('pendente', 'pago', 'vencido', 'cancelado')),
  linha_digitavel text NOT NULL DEFAULT '',
  observacao text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.financeiro_boletos_clientes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cliente_id uuid REFERENCES public.clientes(id) ON DELETE SET NULL,
  cliente_nome text NOT NULL,
  cliente_documento text NOT NULL DEFAULT '',
  cliente_email text NOT NULL DEFAULT '',
  cliente_telefone text NOT NULL DEFAULT '',
  referencia text NOT NULL DEFAULT '',
  descricao text NOT NULL,
  valor_bruto numeric(12,2) NOT NULL CHECK (valor_bruto >= 0),
  taxa_valor numeric(12,2) NOT NULL DEFAULT 0 CHECK (taxa_valor >= 0),
  valor_liquido numeric(12,2) NOT NULL CHECK (valor_liquido >= 0),
  data_emissao date NOT NULL,
  data_vencimento date NOT NULL,
  data_pagamento date,
  status text NOT NULL CHECK (status IN ('pendente', 'pago', 'vencido', 'cancelado')),
  gateway text NOT NULL DEFAULT 'manual',
  nosso_numero text NOT NULL DEFAULT '',
  linha_digitavel text NOT NULL DEFAULT '',
  pix_copia_cola text,
  pix_qr_base64 text,
  boleto_url text,
  gateway_payment_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_fin_contas_vencimento ON public.financeiro_contas_pagar (data_vencimento);
CREATE INDEX IF NOT EXISTS idx_fin_contas_tipo_cat_status ON public.financeiro_contas_pagar (tipo, categoria, status);
CREATE INDEX IF NOT EXISTS idx_fin_contas_nfe_chave ON public.financeiro_contas_pagar (nfe_chave) WHERE nfe_chave IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_fin_boletos_vencimento ON public.financeiro_boletos_clientes (data_vencimento);
CREATE INDEX IF NOT EXISTS idx_fin_boletos_cliente_id ON public.financeiro_boletos_clientes (cliente_id) WHERE cliente_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_fin_boletos_status ON public.financeiro_boletos_clientes (status);

ALTER TABLE public.financeiro_contas_pagar ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.financeiro_boletos_clientes ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.financeiro_contas_pagar, public.financeiro_boletos_clientes FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.financeiro_contas_pagar, public.financeiro_boletos_clientes TO authenticated, service_role;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'financeiro_contas_pagar' AND policyname = 'Autenticados leem financeiro_contas_pagar'
  ) THEN
    CREATE POLICY "Autenticados leem financeiro_contas_pagar"
      ON public.financeiro_contas_pagar FOR SELECT TO authenticated
      USING (true);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'financeiro_contas_pagar' AND policyname = 'Admins gerenciam financeiro_contas_pagar'
  ) THEN
    CREATE POLICY "Admins gerenciam financeiro_contas_pagar"
      ON public.financeiro_contas_pagar FOR ALL TO authenticated
      USING ((SELECT private.has_role((SELECT auth.uid()), 'admin'::app_role)))
      WITH CHECK ((SELECT private.has_role((SELECT auth.uid()), 'admin'::app_role)));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'financeiro_boletos_clientes' AND policyname = 'Autenticados leem financeiro_boletos_clientes'
  ) THEN
    CREATE POLICY "Autenticados leem financeiro_boletos_clientes"
      ON public.financeiro_boletos_clientes FOR SELECT TO authenticated
      USING (true);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'financeiro_boletos_clientes' AND policyname = 'Admins gerenciam financeiro_boletos_clientes'
  ) THEN
    CREATE POLICY "Admins gerenciam financeiro_boletos_clientes"
      ON public.financeiro_boletos_clientes FOR ALL TO authenticated
      USING ((SELECT private.has_role((SELECT auth.uid()), 'admin'::app_role)))
      WITH CHECK ((SELECT private.has_role((SELECT auth.uid()), 'admin'::app_role)));
  END IF;
END $$;

-- 17. PERMISSÕES GLOBAIS (GRANTS) — apenas authenticated e service_role (sem exposição pública anon)
GRANT USAGE ON SCHEMA public TO authenticated, service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO authenticated, service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO authenticated, service_role;

ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO authenticated, service_role;

REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon;

