import { useEffect, useRef, useState } from 'react';
import {
  Sparkles, Loader2, Plus, Square, Globe, Copy, ExternalLink, Database, Lightbulb,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { toast } from '@/hooks/use-toast';
import {
  pesquisarPecaNaInternet,
  type ItemEstoqueEncontrado,
  type ResultadoPesquisaPecaInternet,
} from '@/services/especialistaPecasService';
import type { CatalogProduct } from '../../supabase/functions/_shared/catalog-matching';

const money = (value: number) => Number(value || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

function toCatalogProduct(item: ItemEstoqueEncontrado): CatalogProduct {
  return {
    id: String(item.id || ''),
    codigo: String(item.codigo || item.codigo_fabrica || ''),
    codigo_fabrica: String(item.codigo_fabrica || ''),
    codigo_interno: String(item.codigo_interno || ''),
    nome: String(item.nome || ''),
    marca: String(item.marca || ''),
    aplicacao: String(item.aplicacao || ''),
    categoria: String(item.categoria || ''),
    tipo_veiculo: String(item.tipo_veiculo || ''),
    preco_venda: Number(item.preco_venda || 0),
    estoque_total: Number(item.estoque_total || 0),
  };
}

function pareceCodigoPeca(valor: string): boolean {
  const limpo = valor.trim();
  return !limpo.includes(' ') && limpo.length >= 3 && /\d/.test(limpo);
}

export default function BuscaPecasIA({ onAdd }: { onAdd: (product: CatalogProduct) => void }) {
  const [open, setOpen] = useState(false);
  const [termo, setTermo] = useState('');
  const [ano, setAno] = useState('');
  const [necessidade, setNecessidade] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<ResultadoPesquisaPecaInternet | null>(null);
  const [added, setAdded] = useState<string[]>([]);
  const controller = useRef<AbortController | null>(null);

  useEffect(() => () => controller.current?.abort(), []);

  const changeOpen = (value: boolean) => {
    if (!value) {
      controller.current?.abort();
      setLoading(false);
    }
    setOpen(value);
  };

  const search = async (event: React.FormEvent) => {
    event.preventDefault();
    const termoLimpo = termo.trim();
    if (termoLimpo.length < 2) {
      setError('Informe um veículo/modelo ou código de peça para pesquisar.');
      return;
    }

    controller.current?.abort();
    const abort = new AbortController();
    controller.current = abort;
    setLoading(true);
    setError('');
    setResult(null);
    setAdded([]);

    try {
      const ehCodigo = pareceCodigoPeca(termoLimpo);
      const data = await pesquisarPecaNaInternet({
        codigo: ehCodigo ? termoLimpo : '',
        veiculo: ehCodigo ? '' : termoLimpo,
        ano: ano.trim(),
        necessidade: necessidade.trim(),
        modo_busca: 'venda',
        signal: abort.signal,
      });

      if (abort.signal.aborted) return;
      setResult(data);
      if (!data.ok && data.equivalentesNoEstoque.length === 0) {
        setError(data.erro || 'Não foi possível concluir a busca na internet.');
      }
    } catch (err) {
      if (!abort.signal.aborted) {
        setError(err instanceof Error ? err.message : 'Não foi possível buscar peças agora.');
      }
    } finally {
      if (controller.current === abort) setLoading(false);
    }
  };

  const copiarCodigo = async (texto: string) => {
    try {
      await navigator.clipboard.writeText(texto);
      toast({ title: 'Código copiado!', description: texto });
    } catch {
      // ignora erro de permissão de clipboard
    }
  };

  return <>
    <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)}>
      <Sparkles /> Buscar com IA
    </Button>
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto w-[calc(100%-2rem)]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Globe className="h-5 w-5 text-primary" /> Busca Ativa de Peças · IA + Internet
          </DialogTitle>
          <DialogDescription>
            Consulta o estoque (inclusive por códigos equivalentes de outras marcas), busca aplicação e dicas de venda na internet.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={search} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-[1fr_110px] gap-3">
            <div className="space-y-2">
              <Label htmlFor="ia-veiculo">Veículo / Modelo / Motor ou Código da Peça</Label>
              <Input
                id="ia-veiculo"
                value={termo}
                onChange={e => { setTermo(e.target.value); setResult(null); }}
                placeholder="Ex: Onix 1.0 Turbo, Gol G6 1.6 ou PH5949"
                required
                minLength={2}
                maxLength={150}
                disabled={loading}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="ia-ano">Ano (opcional)</Label>
              <Input
                id="ia-ano"
                type="number"
                value={ano}
                onChange={e => { setAno(e.target.value); setResult(null); }}
                placeholder="2020"
                min={1900}
                max={new Date().getFullYear() + 1}
                disabled={loading}
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="ia-necessidade">Peça / Necessidade do cliente (opcional se informou código)</Label>
            <Textarea
              id="ia-necessidade"
              value={necessidade}
              onChange={e => { setNecessidade(e.target.value); setResult(null); }}
              placeholder="Ex: filtro de óleo, pastilha dianteira com ABS, equivalente de outra marca"
              maxLength={500}
              disabled={loading}
            />
          </div>

          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={loading}>
              {loading ? <Loader2 className="animate-spin" /> : <Sparkles />}
              {loading ? 'Pesquisando estoque e internet…' : 'Buscar peças e equivalentes'}
            </Button>
            {loading && (
              <Button type="button" variant="outline" onClick={() => { controller.current?.abort(); setLoading(false); }}>
                <Square /> Parar
              </Button>
            )}
          </div>
        </form>

        {error && <p role="alert" className="text-sm text-destructive break-words">{error}</p>}

        {result && (
          <div aria-live="polite" className="space-y-4 border-t pt-4">
            {/* 1. Itens encontrados no estoque (incluindo por código equivalente) */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                  <Database className="h-3.5 w-3.5" /> No seu estoque ({result.equivalentesNoEstoque.length})
                </h3>
                {result.ok && (
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-blue-500/15 text-blue-700 dark:text-blue-300">
                    {result.google_search_utilizado
                      ? 'Google Search Ativo'
                      : result.provedor === 'nvidia'
                        ? 'NVIDIA + Web'
                        : 'IA + Web'}
                  </span>
                )}
              </div>

              {result.equivalentesNoEstoque.length === 0 ? (
                <p className="text-xs text-muted-foreground rounded-lg border bg-muted/20 p-3">
                  Nenhuma peça equivalente localizada no estoque atual. Veja os códigos equivalentes encontrados na internet abaixo para cotar ou cadastrar.
                </p>
              ) : (
                <div className="space-y-2">
                  {result.equivalentesNoEstoque.map((item) => {
                    const produto = toCatalogProduct(item);
                    const idKey = produto.id || `${produto.codigo_fabrica}-${produto.nome}`;
                    const jaAdicionado = added.includes(idKey);
                    return (
                      <article key={idKey} className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3 space-y-2">
                        <div className="flex justify-between gap-3">
                          <div className="min-w-0">
                            <h4 className="font-semibold text-sm break-words">{produto.nome}</h4>
                            <p className="text-xs text-muted-foreground break-words">
                              {produto.codigo_interno ? `${produto.codigo_interno} · ` : ''}
                              {produto.codigo_fabrica || produto.codigo} · {produto.marca || '—'}
                            </p>
                          </div>
                          <span className="text-sm font-semibold text-primary shrink-0">{money(produto.preco_venda)}</span>
                        </div>
                        {produto.aplicacao && (
                          <p className="text-xs text-muted-foreground break-words">Aplicação: {produto.aplicacao}</p>
                        )}
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs text-muted-foreground">
                            <strong>{produto.estoque_total}</strong> em estoque
                            {produto.estoque_total <= 0 ? ' · Sem estoque' : ''}
                          </span>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={!produto.id || jaAdicionado}
                            onClick={() => {
                              onAdd(produto);
                              setAdded(prev => [...prev, idKey]);
                            }}
                          >
                            <Plus />{jaAdicionado ? 'Adicionada' : 'Adicionar ao orçamento'}
                          </Button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>

            {/* 2. Aplicação & Códigos Iguais de Outras Marcas (Internet) */}
            {result.ok && (
              <div className="rounded-lg border bg-blue-500/5 border-blue-500/20 p-3 space-y-2.5 text-xs">
                <div>
                  <h3 className="font-bold text-foreground text-sm">
                    {result.dados.nome || 'Referência encontrada'}
                    {result.dados.marca ? ` · ${result.dados.marca}` : ''}
                  </h3>
                  {result.dados.aplicacao && (
                    <p className="text-muted-foreground mt-1 break-words">
                      <strong className="text-foreground">Aplicação:</strong> {result.dados.aplicacao}
                    </p>
                  )}
                  {result.dados.ncm && (
                    <p className="text-muted-foreground mt-0.5">
                      <strong className="text-foreground">NCM sugerido:</strong> <span className="font-mono">{result.dados.ncm}</span>
                    </p>
                  )}
                </div>

                {result.dados.codigos_equivalentes.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                      Códigos iguais de outras marcas (clique para copiar)
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {result.dados.codigos_equivalentes.map((eq, i) => (
                        <button
                          key={i}
                          type="button"
                          onClick={() => void copiarCodigo(eq)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-md border bg-background font-mono text-[11px] font-semibold hover:border-primary hover:text-primary transition-colors"
                          title="Copiar código equivalente"
                        >
                          <Copy className="h-3 w-3 opacity-60" /> {eq}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {result.dados.dica_venda && (
                  <div className="rounded-md border border-amber-500/30 bg-amber-500/10 px-2.5 py-2 flex items-start gap-2">
                    <Lightbulb className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                    <p className="text-foreground break-words">
                      <strong>Ajuda na venda:</strong> {result.dados.dica_venda}
                    </p>
                  </div>
                )}

                {result.dados.perguntas_confirmacao.length > 0 && (
                  <div className="space-y-1">
                    <p className="font-semibold text-foreground">Confirmar com o cliente:</p>
                    {result.dados.perguntas_confirmacao.map((q, i) => (
                      <p key={i} className="text-muted-foreground break-words">• {q}</p>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* 3. Fontes da Internet */}
            {result.fontes_web.length > 0 && (
              <div className="space-y-1 text-xs">
                <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1">
                  <Globe className="h-3 w-3" /> Fontes consultadas na Internet ({result.fontes_web.length})
                </p>
                <div className="flex flex-wrap gap-x-3 gap-y-1">
                  {result.fontes_web.slice(0, 5).map((w, idx) => (
                    <a
                      key={idx}
                      href={w.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1 max-w-[260px] truncate"
                    >
                      <ExternalLink className="h-3 w-3 shrink-0" />
                      <span className="truncate">{w.titulo}</span>
                    </a>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  </>;
}
