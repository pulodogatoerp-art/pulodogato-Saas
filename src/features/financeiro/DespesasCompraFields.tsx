import { CheckCircle2, Clock, Truck, Receipt, ShieldAlert } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { DespesaCompraItemInput } from '@/services/financeiroService';

export interface DespesaDraftItem {
  valor: string;
  pago: boolean;
  data: string;
}

export interface DespesasCompraDraft {
  frete: DespesaDraftItem;
  custasBoleto: DespesaDraftItem;
  outras: DespesaDraftItem;
}

export function createEmptyDespesasCompraDraft(hoje: string): DespesasCompraDraft {
  return {
    frete: { valor: '', pago: false, data: hoje },
    custasBoleto: { valor: '', pago: false, data: hoje },
    outras: { valor: '', pago: false, data: hoje },
  };
}

export function despesasDraftToInputs(
  draft: DespesasCompraDraft,
  parseNum: (v: string) => number,
): DespesaCompraItemInput[] {
  return [
    {
      categoria: 'Frete de Compra',
      label: 'Frete de Compra',
      valor: parseNum(draft.frete.valor),
      pago: draft.frete.pago,
      data: draft.frete.data,
    },
    {
      categoria: 'Custas de Boleto / Taxas',
      label: 'Custas de Boleto / Taxas',
      valor: parseNum(draft.custasBoleto.valor),
      pago: draft.custasBoleto.pago,
      data: draft.custasBoleto.data,
    },
    {
      categoria: 'Seguro / Outras Despesas',
      label: 'Seguro / Outras Despesas',
      valor: parseNum(draft.outras.valor),
      pago: draft.outras.pago,
      data: draft.outras.data,
    },
  ].filter((item) => item.valor > 0);
}

interface DespesasCompraFieldsProps {
  value: DespesasCompraDraft;
  onChange: (next: DespesasCompraDraft) => void;
  freteXmlSugestao?: number;
  className?: string;
}

const LINHAS: Array<{
  key: keyof DespesasCompraDraft;
  label: string;
  placeholder: string;
  icon: typeof Truck;
}> = [
  { key: 'frete', label: 'Frete de Compra', placeholder: '0,00', icon: Truck },
  { key: 'custasBoleto', label: 'Custas de Boleto / Taxas', placeholder: '0,00', icon: Receipt },
  { key: 'outras', label: 'Seguro / Outras Despesas', placeholder: '0,00', icon: ShieldAlert },
];

export default function DespesasCompraFields({
  value,
  onChange,
  freteXmlSugestao,
  className,
}: DespesasCompraFieldsProps) {
  const updateItem = (key: keyof DespesasCompraDraft, patch: Partial<DespesaDraftItem>) => {
    onChange({
      ...value,
      [key]: { ...value[key], ...patch },
    });
  };

  return (
    <div className={cn('rounded-xl border border-dashed border-primary/30 bg-background/60 p-3 space-y-2.5', className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
          Despesas Acessórias da Compra (Opcional — lançadas separadas para filtro no Financeiro)
        </p>
        {freteXmlSugestao && freteXmlSugestao > 0 ? (
          <button
            type="button"
            onClick={() =>
              updateItem('frete', {
                valor: freteXmlSugestao.toFixed(2).replace('.', ','),
              })
            }
            className="text-[11px] font-semibold text-primary hover:underline"
          >
            Usar frete XML ({freteXmlSugestao.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })})
          </button>
        ) : null}
      </div>

      <div className="grid grid-cols-1 gap-2">
        {LINHAS.map(({ key, label, placeholder, icon: Icon }) => {
          const item = value[key];
          return (
            <div
              key={key}
              className="grid grid-cols-1 sm:grid-cols-[1.4fr_0.9fr_auto_1fr] items-center gap-2 rounded-lg border bg-card/70 px-2.5 py-2"
            >
              <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                <Icon size={14} className="text-primary shrink-0" />
                <span>{label}</span>
              </div>

              <div className="relative">
                <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] text-muted-foreground">R$</span>
                <input
                  type="text"
                  inputMode="decimal"
                  aria-label={`Valor de ${label}`}
                  value={item.valor}
                  onChange={(e) => updateItem(key, { valor: e.target.value })}
                  placeholder={placeholder}
                  className="w-full rounded-lg border bg-background pl-7 pr-2.5 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-primary/30"
                />
              </div>

              <button
                type="button"
                aria-pressed={item.pago}
                onClick={() => updateItem(key, { pago: !item.pago })}
                className={cn(
                  'inline-flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-bold transition-colors whitespace-nowrap',
                  item.pago
                    ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                    : 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-400',
                )}
              >
                {item.pago ? <CheckCircle2 size={12} /> : <Clock size={12} />}
                {item.pago ? 'Já pago' : 'Não pago'}
              </button>

              <div className="flex items-center gap-1.5">
                <span className="text-[10px] font-semibold uppercase text-muted-foreground whitespace-nowrap">
                  {item.pago ? 'Pagto' : 'Venc.'}
                </span>
                <input
                  type="date"
                  aria-label={`${item.pago ? 'Data de pagamento' : 'Vencimento'} de ${label}`}
                  value={item.data}
                  onChange={(e) => updateItem(key, { data: e.target.value })}
                  className="w-full rounded-lg border bg-background px-2 py-1 text-xs focus:outline-none focus:ring-2 focus:ring-primary/30"
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
