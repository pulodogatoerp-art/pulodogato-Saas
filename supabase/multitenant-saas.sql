-- =============================================================================
-- PULO DO GATO ERP — PREPARAÇÃO MULTI-TENANT SAAS (OPT-IN / FASE 3)
-- Execute SOMENTE quando for abrir o sistema para múltiplas lojas/tenants.
-- Pré-requisito no frontend antes de criar a 2ª empresa:
--   1. Passar `empresa_id` ao inserir/upsert em `configuracoes` com
--      `onConflict: 'empresa_id,chave'` (em vez de apenas `'chave'`).
--   2. Incluir `empresa_id` no payload de inserção ou definir DEFAULT
--      `public.current_empresa_id()` nas colunas abaixo (já configurado!).
-- =============================================================================

-- 1. TABELA DE EMPRESAS / TENANTS
CREATE TABLE IF NOT EXISTS public.empresas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nome_fantasia TEXT NOT NULL,
  razao_social TEXT NOT NULL DEFAULT '',
  cnpj TEXT NOT NULL DEFAULT '',
  plano TEXT NOT NULL DEFAULT 'free' CHECK (plano IN ('free', 'pro', 'enterprise')),
  ativo BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.empresas ENABLE ROW LEVEL SECURITY;

-- Loja matriz padrão para backfill seguro dos dados existentes
INSERT INTO public.empresas (id, nome_fantasia, razao_social, plano, ativo)
VALUES (
  '00000000-0000-0000-0000-000000000001',
  'PULO DO GATO Matriz',
  'PULO DO GATO AutoPeças LTDA',
  'free',
  true
)
ON CONFLICT (id) DO NOTHING;

-- 2. COLUNA empresa_id EM PROFILES (vincula cada usuário a uma loja)
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS empresa_id UUID REFERENCES public.empresas(id);

UPDATE public.profiles
SET empresa_id = '00000000-0000-0000-0000-000000000001'
WHERE empresa_id IS NULL;

ALTER TABLE public.profiles
  ALTER COLUMN empresa_id SET DEFAULT '00000000-0000-0000-0000-000000000001';

CREATE INDEX IF NOT EXISTS idx_profiles_empresa_id ON public.profiles(empresa_id);

-- 3. FUNÇÃO HELPER: retorna a empresa do usuário logado
CREATE OR REPLACE FUNCTION public.current_empresa_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (SELECT p.empresa_id FROM public.profiles p WHERE p.id = auth.uid() LIMIT 1),
    '00000000-0000-0000-0000-000000000001'::uuid
  );
$$;

REVOKE ALL ON FUNCTION public.current_empresa_id() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.current_empresa_id() TO authenticated, service_role;

-- 4. ADICIONA empresa_id NAS TABELAS DE NEGÓCIO + BACKFILL + DEFAULT
DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'produtos',
    'lotes',
    'nfe_importadas',
    'clientes',
    'configuracoes',
    'orcamentos',
    'vendas',
    'api_keys'
  ]
  LOOP
    EXECUTE format('ALTER TABLE public.%I ADD COLUMN IF NOT EXISTS empresa_id UUID REFERENCES public.empresas(id)', t);
    EXECUTE format('UPDATE public.%I SET empresa_id = %L::uuid WHERE empresa_id IS NULL', t, '00000000-0000-0000-0000-000000000001');
    EXECUTE format('ALTER TABLE public.%I ALTER COLUMN empresa_id SET DEFAULT public.current_empresa_id()', t);
    EXECUTE format('ALTER TABLE public.%I ALTER COLUMN empresa_id SET NOT NULL', t);
    EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON public.%I(empresa_id)', 'idx_' || t || '_empresa_id', t);
  END LOOP;
END
$$;

-- Em modo multi-loja, cada empresa tem sua própria chave de configuração (ex.: empresa_cnpj, nfe_proximo_numero)
ALTER TABLE public.configuracoes DROP CONSTRAINT IF EXISTS configuracoes_chave_key;
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'configuracoes_empresa_chave_key'
  ) THEN
    ALTER TABLE public.configuracoes
      ADD CONSTRAINT configuracoes_empresa_chave_key UNIQUE (empresa_id, chave);
  END IF;
END
$$;

-- 5. POLICIES DE ISOLAMENTO POR EMPRESA (RLS)
DROP POLICY IF EXISTS "Usuario ve propria empresa" ON public.empresas;
CREATE POLICY "Usuario ve propria empresa"
  ON public.empresas FOR SELECT TO authenticated
  USING (id = public.current_empresa_id());

DROP POLICY IF EXISTS "Autenticados leem produtos" ON public.produtos;
DROP POLICY IF EXISTS "Admins gerenciam produtos" ON public.produtos;
CREATE POLICY "Tenant gerencia produtos"
  ON public.produtos FOR ALL TO authenticated
  USING (empresa_id = public.current_empresa_id())
  WITH CHECK (empresa_id = public.current_empresa_id());

DROP POLICY IF EXISTS "Autenticados leem lotes" ON public.lotes;
DROP POLICY IF EXISTS "Admins gerenciam lotes" ON public.lotes;
CREATE POLICY "Tenant gerencia lotes"
  ON public.lotes FOR ALL TO authenticated
  USING (empresa_id = public.current_empresa_id())
  WITH CHECK (empresa_id = public.current_empresa_id());

DROP POLICY IF EXISTS "Autenticados leem nfe" ON public.nfe_importadas;
DROP POLICY IF EXISTS "Autenticados inserem nfe" ON public.nfe_importadas;
DROP POLICY IF EXISTS "Admins gerenciam nfe" ON public.nfe_importadas;
CREATE POLICY "Tenant gerencia nfe"
  ON public.nfe_importadas FOR ALL TO authenticated
  USING (empresa_id = public.current_empresa_id())
  WITH CHECK (empresa_id = public.current_empresa_id());

DROP POLICY IF EXISTS "Autenticados gerenciam clientes" ON public.clientes;
CREATE POLICY "Tenant gerencia clientes"
  ON public.clientes FOR ALL TO authenticated
  USING (empresa_id = public.current_empresa_id())
  WITH CHECK (empresa_id = public.current_empresa_id());

DROP POLICY IF EXISTS "Autenticados leem configuracoes" ON public.configuracoes;
DROP POLICY IF EXISTS "Admins gerenciam configuracoes" ON public.configuracoes;
CREATE POLICY "Tenant le configuracoes"
  ON public.configuracoes FOR SELECT TO authenticated
  USING (empresa_id = public.current_empresa_id());
CREATE POLICY "Tenant admin gerencia configuracoes"
  ON public.configuracoes FOR ALL TO authenticated
  USING (empresa_id = public.current_empresa_id() AND public.has_role(auth.uid(), 'admin'))
  WITH CHECK (empresa_id = public.current_empresa_id() AND public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "Autenticados gerenciam orcamentos" ON public.orcamentos;
CREATE POLICY "Tenant gerencia orcamentos"
  ON public.orcamentos FOR ALL TO authenticated
  USING (empresa_id = public.current_empresa_id())
  WITH CHECK (empresa_id = public.current_empresa_id());

DROP POLICY IF EXISTS "Autenticados gerenciam vendas" ON public.vendas;
CREATE POLICY "Tenant gerencia vendas"
  ON public.vendas FOR ALL TO authenticated
  USING (empresa_id = public.current_empresa_id())
  WITH CHECK (empresa_id = public.current_empresa_id());

DROP POLICY IF EXISTS "Admins gerenciam api_keys" ON public.api_keys;
CREATE POLICY "Tenant admin gerencia api_keys"
  ON public.api_keys FOR ALL TO authenticated
  USING (empresa_id = public.current_empresa_id() AND public.has_role(auth.uid(), 'admin'))
  WITH CHECK (empresa_id = public.current_empresa_id() AND public.has_role(auth.uid(), 'admin'));
