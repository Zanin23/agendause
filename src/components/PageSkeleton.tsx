import { Skeleton } from "@/components/ui/skeleton";

/* Carregamento de rota: mantém a forma da página (cabeçalho + cartões) em vez
   de trocar tudo por uma tela vazia com "Carregando página…". */
export const PageLoading = () => (
  <div className="min-h-screen bg-background" role="status" aria-live="polite" aria-label="Carregando página">
    <div className="border-b border-border">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-4">
        <Skeleton className="h-8 w-36" />
        <div className="hidden sm:flex items-center gap-2">
          <Skeleton className="h-9 w-24" />
          <Skeleton className="h-9 w-28" />
          <Skeleton className="h-9 w-24" />
          <Skeleton className="h-9 w-9 rounded-full" />
        </div>
      </div>
    </div>
    <main className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-10 space-y-6">
      <div className="space-y-2">
        <Skeleton className="h-8 w-56 max-w-full" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-24 rounded-2xl" />
        ))}
      </div>
      <CardListSkeleton rows={3} />
    </main>
  </div>
);

/* Lista de cartões em carregamento, para as telas principais. */
export const CardListSkeleton = ({ rows = 3, label = "Carregando…" }: { rows?: number; label?: string }) => (
  <div className="grid gap-3" role="status" aria-live="polite" aria-label={label}>
    {Array.from({ length: rows }).map((_, i) => (
      <div key={i} className="rounded-2xl border border-border bg-card/60 p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <Skeleton className="h-5 w-48 max-w-[60%]" />
          <Skeleton className="h-6 w-20 rounded-full" />
        </div>
        <Skeleton className="h-4 w-72 max-w-full" />
        <Skeleton className="h-2 w-full rounded-full" />
      </div>
    ))}
  </div>
);
