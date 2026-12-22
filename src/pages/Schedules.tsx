import { useEffect, useMemo, useState } from "react";
import { confirmDialog } from "@/components/ConfirmDialog";
import { Link, useNavigate } from "react-router-dom";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { Plus, ClipboardList, Search, ExternalLink, Trash2, Send, CheckCircle2, Network, ListPlus, Building2, RotateCcw, ChevronDown } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { usePermissions } from "@/hooks/usePermissions";
import { AppHeader } from "@/components/AppHeader";
import { SEO } from "@/components/SEO";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { CardListSkeleton } from "@/components/PageSkeleton";
import { BackButton } from "@/components/BackButton";
import {
  ehCronogramaLivre,
  scheduleStatusLabel as statusLabel,
  scheduleStatusVariant as statusVariant,
  tituloDoCronograma,
} from "@/lib/schedule";
import { ROTULO_CONCLUIDOS, separarConcluidos } from "@/lib/schedulesOrdenacao";
import { parseDateOnly } from "@/lib/clientHealth";

type Row = {
  id: string;
  client_name: string;
  kind?: string | null;
  title?: string | null;
  subject?: string | null;
  start_date: string;
  status: string;
  cadence: string;
  modality: string;
  accepted_at: string | null;
  progress?: number;
  total?: number;
  done?: number;
};

function ScheduleCard({
  row: r,
  concluido,
  onVisualizar,
  onEditar,
  onRemover,
  onPublicar,
  onConcluir,
  onReabrir,
}: {
  row: Row;
  concluido?: boolean;
  onVisualizar: () => void;
  onEditar: () => void;
  onRemover: () => void;
  onPublicar: () => void;
  onConcluir: () => void;
  onReabrir: () => void;
}) {
  const livre = ehCronogramaLivre(r);
  return (
    <Card
      className={
        concluido
          ? "opacity-80 transition-opacity hover:border-primary/50 hover:opacity-100"
          : "hover:border-primary/50 transition-colors"
      }
    >
      <CardContent className="p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <Link to={`/cronogramas/${r.id}`} className="min-w-0 flex-1">
            <h3 className="font-semibold break-words flex items-center gap-2">
              {tituloDoCronograma(r)}
              {livre ? (
                <span className="inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full bg-violet-500/10 text-violet-700 dark:text-violet-300">
                  <ListPlus className="h-3 w-3" /> Livre{r.subject ? ` · ${r.subject}` : ""}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full bg-muted text-muted-foreground">
                  <Building2 className="h-3 w-3" /> Implantação
                </span>
              )}
            </h3>
            <div className="text-xs text-muted-foreground mt-1 flex flex-wrap gap-3">
              <span>Início: {format(parseDateOnly(r.start_date) ?? new Date(r.start_date), "d MMM yyyy", { locale: ptBR })}</span>
              {!livre && (
                <>
                  <span>Cadência: {r.cadence}</span>
                  <span>Modalidade: {r.modality}</span>
                </>
              )}
            </div>
          </Link>
          <div className="flex items-center gap-2">
            {r.accepted_at && <Badge variant="success">Aceito</Badge>}
            <Badge variant={statusVariant(r.status)}>{statusLabel(r.status)}</Badge>
            {r.status === "draft" && (
              <Button variant="ghost" size="sm" title="Publicar (tornar ativo)" aria-label="Publicar (tornar ativo)" className="min-h-11 min-w-11" onClick={onPublicar}>
                <Send className="h-4 w-4" />
              </Button>
            )}
            {r.status === "active" && (r.progress ?? 0) === 100 && (
              <Button variant="ghost" size="sm" title="Marcar como concluído" aria-label="Marcar como concluído" className="min-h-11 min-w-11" onClick={onConcluir}>
                <CheckCircle2 className="h-4 w-4" />
              </Button>
            )}
            {r.status === "completed" && (
              <Button variant="ghost" size="sm" title="Reabrir (voltar para ativo)" aria-label="Reabrir (voltar para ativo)" className="min-h-11 min-w-11" onClick={onReabrir}>
                <RotateCcw className="h-4 w-4" />
              </Button>
            )}
            <Button variant="ghost" size="sm" onClick={onVisualizar} title="Ver organograma" aria-label="Ver organograma" className="min-h-11 min-w-11">
              <Network className="h-4 w-4" />
            </Button>
            <Button variant="ghost" size="sm" onClick={onEditar} title={concluido ? "Abrir" : "Editar"} aria-label={concluido ? "Abrir cronograma" : "Editar cronograma"} className="min-h-11 min-w-11">
              <ExternalLink className="h-4 w-4" />
            </Button>
            <Button variant="ghost" size="sm" onClick={onRemover} className="text-destructive min-h-11 min-w-11" title="Remover" aria-label="Remover cronograma">
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        </div>
        <div className="space-y-1">
          <div className="flex items-center justify-between text-xs">
            <span className="text-muted-foreground">
              Progresso {r.done ?? 0}/{r.total ?? 0} etapas
            </span>
            <span className="font-semibold text-primary tabular-nums">{r.progress ?? 0}%</span>
          </div>
          <div className="h-2 rounded-full bg-muted overflow-hidden">
            <div
              className="h-full bg-primary transition-all"
              style={{ width: `${r.progress ?? 0}%` }}
            />
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

export default function Schedules() {
  const { user } = useAuth();
  const { isAdmin, screenPermissions, schedulePermissions, hasScreenPermission, hasSchedulePermission, loading: roleLoading } = usePermissions();
  const navigate = useNavigate();
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [filtro, setFiltro] = useState<"todos" | "implantacao" | "livre">("todos");
  const [busca, setBusca] = useState("");
  // O bloco de concluídos fica recolhido para não se misturar com os ativos.
  const [mostrarConcluidos, setMostrarConcluidos] = useState(false);

  const load = async () => {
    setLoading(true);
    let query = supabase
      .from("implementation_schedules")
      .select("id,client_name,kind,title,subject,start_date,status,cadence,modality,accepted_at");

    const { data, error } = await query.order("start_date", { ascending: false });
    if (error) toast.error(error.message);
    const base = (data as Row[]) || [];

    // fetch item counts per schedule via phases
    const withProgress = await Promise.all(
      base.map(async (r) => {
        const { data: phases } = await supabase
          .from("schedule_phases")
          .select("id")
          .eq("schedule_id", r.id);
        const phaseIds = (phases || []).map((p: any) => p.id);
        if (phaseIds.length === 0) return { ...r, progress: 0, total: 0, done: 0 };
        const { data: items } = await supabase
          .from("schedule_items")
          .select("status")
          .in("phase_id", phaseIds);
        const total = items?.length || 0;
        const done = (items || []).filter((i: any) => i.status === "done" || i.status === "validated").length;
        const progress = total > 0 ? Math.round((done / total) * 100) : 0;
        return { ...r, progress, total, done };
      })
    );
    setRows(withProgress);
    setLoading(false);
  };

  useEffect(() => {
    if (user) load();
  }, [user?.id]);

  /** Lista visível (permissão + filtro de tipo) com os concluídos separados no fim. */
  const { ativos, concluidos } = useMemo(
    () =>
      separarConcluidos(
        rows
          .filter((r) => hasSchedulePermission(r.id))
          .filter((r) =>
            filtro === "todos" ? true : filtro === "livre" ? ehCronogramaLivre(r) : !ehCronogramaLivre(r),
          )
          .filter((r) => {
            const termo = busca.trim().toLowerCase();
            if (!termo) return true;
            return [tituloDoCronograma(r), r.client_name, r.subject ?? ""]
              .join(" ")
              .toLowerCase()
              .includes(termo);
          }),
      ),
    // hasSchedulePermission depende das permissões carregadas (schedulePermissions/screenPermissions/isAdmin)
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rows, filtro, busca, schedulePermissions, screenPermissions, isAdmin],
  );

  const remove = async (id: string) => {
    if (!await confirmDialog("Remover este cronograma?")) return;
    // `.select("id")` mostra se a exclusão aconteceu: RLS bloqueado não é erro,
    // é "zero linhas" — e o cronograma continuaria aparecendo.
    const { data, error } = await supabase
      .from("implementation_schedules")
      .delete()
      .eq("id", id)
      .select("id");
    if (error) return toast.error(error.message);
    if (!data || data.length === 0) {
      toast.error("O cronograma não foi removido: o servidor não autorizou a exclusão.");
      load();
      return;
    }
    toast.success("Cronograma removido");
    load();
  };

  const changeStatus = async (id: string, status: string, msg: string) => {
    const { data, error } = await supabase
      .from("implementation_schedules")
      .update({ status })
      .eq("id", id)
      .select("id");
    if (error) return toast.error(error.message);
    if (!data || data.length === 0) {
      toast.error("O status não foi salvo: o servidor não autorizou a alteração.");
      load();
      return;
    }
    toast.success(msg);
    load();
  };

  const propsDoCard = (r: Row, concluido?: boolean) => ({
    row: r,
    concluido,
    onVisualizar: () => navigate(`/cronogramas/${r.id}/visualizar`),
    onEditar: () => navigate(`/cronogramas/${r.id}`),
    onRemover: () => remove(r.id),
    onPublicar: () => changeStatus(r.id, "active", "Cronograma publicado"),
    onConcluir: () => changeStatus(r.id, "completed", "Cronograma concluído"),
    onReabrir: () => changeStatus(r.id, "active", "Cronograma reaberto"),
  });

  if (roleLoading) return <div className="p-8 text-center text-muted-foreground">Carregando permissões...</div>;
  if (!hasScreenPermission('schedules') && Object.keys(rows).length === 0 && !loading) {
    return (
      <div className="min-h-screen bg-background">
        <AppHeader />
        <main className="max-w-3xl mx-auto px-4 py-20 text-center">
          <BackButton to="/" />
          <div className="mt-6 p-8 rounded-2xl border border-border bg-card/60">
            <h1 className="text-2xl font-semibold">Acesso Restrito</h1>
            <p className="text-muted-foreground mt-2">Apenas administradores podem gerenciar cronogramas.</p>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <SEO
        title="Cronogramas — TreinaCheck"
        description="Cronogramas de implantação do ERP USE e cronogramas livres para qualquer outro planejamento."
        path="/cronogramas"
      />
      <AppHeader />
      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-10 space-y-6">
        <div className="flex items-end justify-between flex-wrap gap-3">
          <div>
            <BackButton to="/" />
            <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight mt-2 flex items-center gap-2">
              <ClipboardList className="h-7 w-7 text-primary" /> Cronogramas
            </h1>
            <p className="text-muted-foreground mt-1 text-sm">
              Cronogramas de implantação do ERP USE e cronogramas livres — para obra, evento, manutenção ou qualquer
              outra coisa que você queira planejar e preencher à mão.
            </p>
          </div>
          <Button onClick={() => navigate("/cronogramas/novo")}>
            <Plus className="h-4 w-4" /> Novo cronograma
          </Button>
        </div>

        {!loading && rows.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[12rem]">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" aria-hidden="true" />
              <Input
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Buscar cronograma ou empresa…"
                aria-label="Buscar cronograma ou empresa"
                className="pl-9"
              />
            </div>
            {([
              { id: "todos", rotulo: `Todos (${rows.length})` },
              { id: "implantacao", rotulo: `Implantações (${rows.filter((r) => !ehCronogramaLivre(r)).length})` },
              { id: "livre", rotulo: `Livres (${rows.filter((r) => ehCronogramaLivre(r)).length})` },
            ] as const).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFiltro(f.id)}
                aria-pressed={filtro === f.id}
                className={`px-4 h-10 rounded-full border text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                  filtro === f.id
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border text-muted-foreground hover:text-foreground hover:border-primary/50"
                }`}
              >
                {f.rotulo}
              </button>
            ))}
          </div>
        )}

        {loading ? (
          <CardListSkeleton rows={4} label="Carregando cronogramas" />
        ) : rows.length === 0 ? (
          <Card>
            <CardContent className="py-12 text-center space-y-3">
              <ClipboardList className="h-10 w-10 mx-auto text-muted-foreground/60" />
              <p className="text-muted-foreground">Nenhum cronograma criado ainda.</p>
              <Button onClick={() => navigate("/cronogramas/novo")}>
                <Plus className="h-4 w-4" /> Criar primeiro cronograma
              </Button>
            </CardContent>
          </Card>
        ) : ativos.length === 0 && concluidos.length === 0 ? (
          <Card>
            <CardContent className="py-12 text-center space-y-3">
              <ClipboardList className="h-10 w-10 mx-auto text-muted-foreground/60" />
              <p className="text-muted-foreground">
                {busca.trim()
                  ? `Nenhum cronograma encontrado para “${busca.trim()}”.`
                  : filtro === "livre"
                    ? "Nenhum cronograma livre por aqui ainda."
                    : "Nenhum cronograma neste filtro."}
              </p>
              <div className="flex flex-wrap justify-center gap-2">
                {(busca.trim() || filtro !== "todos") && (
                  <Button
                    variant="outline"
                    onClick={() => {
                      setBusca("");
                      setFiltro("todos");
                    }}
                  >
                    Limpar busca e filtro
                  </Button>
                )}
                <Button onClick={() => navigate("/cronogramas/novo")}>
                  <Plus className="h-4 w-4" /> Novo cronograma
                </Button>
              </div>
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-3">
            {ativos.length > 0 && (
              <div className="grid gap-3">
                {ativos.map((r) => (
                  <ScheduleCard key={r.id} {...propsDoCard(r)} />
                ))}
              </div>
            )}

            {concluidos.length > 0 && (
              <section className="mt-4 rounded-2xl border border-border bg-card/40">
                <button
                  type="button"
                  onClick={() => setMostrarConcluidos((v) => !v)}
                  aria-expanded={mostrarConcluidos || busca.trim().length > 0}
                  aria-controls="cronogramas-concluidos"
                  className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <CheckCircle2 className="h-4 w-4 text-muted-foreground shrink-0" />
                    <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      {ROTULO_CONCLUIDOS} ({concluidos.length})
                    </span>
                    <span className="hidden sm:inline text-xs text-muted-foreground truncate">
                      — finalizados, fora da lista dos ativos
                    </span>
                  </span>
                  <ChevronDown
                    className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform ${
                      mostrarConcluidos || busca.trim().length > 0 ? "rotate-180" : ""
                    }`}
                  />
                </button>
                {(mostrarConcluidos || busca.trim().length > 0) && (
                  <div id="cronogramas-concluidos" className="grid gap-3 px-3 pb-3 sm:px-4 sm:pb-4">
                    {concluidos.map((r) => (
                      <ScheduleCard key={r.id} {...propsDoCard(r, true)} />
                    ))}
                  </div>
                )}
              </section>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
