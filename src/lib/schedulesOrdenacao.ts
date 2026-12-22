/* ---------------------------------------------------------------------------
   Ordem da lista de cronogramas (tela “Cronogramas”).

   Cronograma concluído (status `completed`) vai para o fim da lista, abaixo
   dos que ainda estão em andamento — assim o que está ativo aparece primeiro e
   os concluídos ficam agrupados embaixo, num bloco rotulado. Dentro de cada
   bloco a ordem original (início mais recente primeiro) é preservada.
--------------------------------------------------------------------------- */

/** Status de cronograma concluído: vai para o fim da lista. */
export const STATUS_CONCLUIDOS = ["completed"] as const;

/** Rótulo do bloco de cronogramas concluídos. */
export const ROTULO_CONCLUIDOS = "Concluídos";

export function cronogramaConcluido(row?: { status?: string | null } | null): boolean {
  const status = row?.status ?? "";
  return (STATUS_CONCLUIDOS as readonly string[]).includes(status);
}

/**
 * Mantém a ordem recebida e separa em dois blocos usando o critério informado.
 * É a base do `separarConcluidos` (que olha só o status do cronograma) e serve
 * também para listas que trazem a conclusão em outro campo (ex.: o relatório de
 * implantações).
 */
export function separarPorConclusao<T>(rows: T[], ehConcluido: (row: T) => boolean): {
  ativos: T[];
  concluidos: T[];
} {
  const ativos: T[] = [];
  const concluidos: T[] = [];
  rows.forEach((row) => {
    (ehConcluido(row) ? concluidos : ativos).push(row);
  });
  return { ativos, concluidos };
}

/** Mantém a ordem recebida e separa os concluídos num segundo bloco. */
export function separarConcluidos<T extends { status?: string | null }>(rows: T[]): {
  ativos: T[];
  concluidos: T[];
} {
  return separarPorConclusao<T>(rows, (row) => cronogramaConcluido(row));
}
