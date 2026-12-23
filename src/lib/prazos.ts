/* ---------------------------------------------------------------------------
   Regra de prazo das etapas — "Em andamento" x "Atrasado".

   Toda tela (cronograma interno, relatório público, listas e relatórios) usa
   estas mesmas funções para não divergir:

     · Em andamento  -> NUNCA vira "Atrasado". Se passou da data prevista,
                        continua "Em andamento" (azul) e ganha só um aviso
                        discreto em âmbar ("Fora do prazo previsto").
     · Pendente / não iniciado / bloqueado (sem iniciar) -> passou da data
                        prevista: sim, é "Atrasado" (vermelho).
     · Concluída / validada / não aplicável / cancelada -> nunca é atraso.

   Cores semânticas fixas (independentes do tema):
     verde   #16A34A  Validado / Assinado / Tudo em dia
     azul    #2563EB  Em andamento / Concluído
     âmbar   #D97706  Aviso (em andamento após a data) e Pendente de assinatura
     vermelho #DC2626 Atrasado
--------------------------------------------------------------------------- */

export const COR_TUDO_EM_DIA = "#16A34A";
export const COR_VALIDADO = "#16A34A";
export const COR_ANDAMENTO = "#2563EB";
export const COR_CONCLUIDO = "#2563EB";
export const COR_AVISO = "#D97706";
export const COR_ATRASADO = "#DC2626";
export const COR_NEUTRO = "#64748B";

/** Etapa concluída: 'done' ou 'validated' (validada por assinatura do cliente). */
export const estaConcluida = (status?: string | null): boolean =>
  status === "done" || status === "validated";

/** Etapa marcada como "Em andamento". */
export const emAndamento = (status?: string | null): boolean => status === "in_progress";

const DATA_ISO = /^\d{4}-\d{2}-\d{2}$/;

const diaValido = (valor?: string | null): string | null => {
  if (!valor) return null;
  const dia = String(valor).trim().slice(0, 10);
  return DATA_ISO.test(dia) ? dia : null;
};

/** A data prevista (yyyy-mm-dd) ficou para trás do dia de hoje. */
export function passouDaDataPrevista(
  planned_date?: string | null,
  hoje?: string | null,
): boolean {
  const planejado = diaValido(planned_date);
  const hojeDia = diaValido(hoje);
  if (!planejado || !hojeDia) return false;
  return planejado < hojeDia;
}

export type ItemPrazo = {
  status?: string | null;
  planned_date?: string | null;
  cancelled_at?: string | null;
};

/** Etapa que entra na conta: não é "não aplicável" nem cancelada. */
const entraNaConta = (item: ItemPrazo) =>
  item.status !== "not_applicable" && !item.cancelled_at;

/** Etapa encerrada: concluída, validada, não aplicável ou cancelada. */
export const estaFinalizada = (item: ItemPrazo) =>
  estaConcluida(item.status) || !entraNaConta(item);

/** Em andamento que passou da data prevista: segue em andamento, só com aviso. */
export const emAndamentoForaDoPrazo = (item: ItemPrazo, hoje: string): boolean =>
  entraNaConta(item) && emAndamento(item.status) && passouDaDataPrevista(item.planned_date, hoje);

/** Etapa sem data prevista preenchida: não entra em conta de atraso. */
export const semDataPrevista = (item: ItemPrazo): boolean => !diaValido(item.planned_date);

/** Rótulo de etapa sem data prevista. */
export const ROTULO_SEM_DATA = "A definir data";

/**
 * Atraso crítico (vermelho): só para etapas que NÃO estão em andamento e NÃO
 * estão finalizadas (pendente, não iniciado, bloqueado ou marcado "Atrasado").
 * Sem data prevista, nunca é atraso: a etapa fica "A definir data".
 */
export const atrasadaCritica = (item: ItemPrazo, hoje: string): boolean =>
  entraNaConta(item) &&
  !semDataPrevista(item) &&
  !estaConcluida(item.status) &&
  !emAndamento(item.status) &&
  (item.status === "overdue" || passouDaDataPrevista(item.planned_date, hoje));

/** Rótulo padrão do aviso âmbar de etapa em andamento com data vencida. */
export const AVISO_FORA_DO_PRAZO = "Fora do prazo previsto";
