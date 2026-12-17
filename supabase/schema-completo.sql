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

-- TRIGGER AUTOMÁTICO: O primeiro usuário criado torna-se Administrador automaticamente
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  is_first_user BOOLEAN;
BEGIN
  INSERT INTO public.profiles (id, nome)
  VALUES (NEW.id, COALESCE(NEW.raw_user_meta_data->>'nome', split_part(NEW.email, '@', 1)))
  ON CONFLICT (id) DO NOTHING;

  SELECT NOT EXISTS (SELECT 1 FROM public.user_roles) INTO is_first_user;

  IF is_first_user THEN
    INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'admin')
    ON CONFLICT (user_id, role) DO NOTHING;
  ELSE
    INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'vendedor')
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
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'Autenticacao obrigatoria';
  END IF;
  IF qty IS NULL OR qty <= 0 THEN
    RAISE EXCEPTION 'Quantidade invalida';
  END IF;

  UPDATE public.produtos
  SET estoque_total = GREATEST(0, estoque_total - qty),
      updated_at = now()
  WHERE id = pid;
END;
$$;

REVOKE ALL ON FUNCTION public.decrement_stock(UUID, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.decrement_stock(UUID, INTEGER) TO authenticated;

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

DROP POLICY IF EXISTS "Autenticados leem certificados-a1" ON storage.objects;
CREATE POLICY "Autenticados leem certificados-a1"
ON storage.objects FOR SELECT TO authenticated
USING (bucket_id = 'certificados-a1');

DROP POLICY IF EXISTS "Admins gerenciam certificados-a1" ON storage.objects;
CREATE POLICY "Admins gerenciam certificados-a1"
ON storage.objects FOR ALL TO authenticated
USING (bucket_id = 'certificados-a1' AND (SELECT private.has_role((SELECT auth.uid()), 'admin'::public.app_role)))
WITH CHECK (bucket_id = 'certificados-a1' AND (SELECT private.has_role((SELECT auth.uid()), 'admin'::public.app_role)));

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

