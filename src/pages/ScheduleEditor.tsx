import { publicUrl } from "@/lib/publicUrl";
import { confirmDialog } from "@/components/ConfirmDialog";
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { format } from "date-fns";
import {
  ArrowUp, ArrowDown, Plus, Trash2, Copy, Printer, Link2, Download, Save,
  ChevronDown, ChevronRight, CheckCircle2, Circle, Clock, Ban, CalendarClock, Settings2,
  CalendarDays, Flag, Unlink, Handshake, FileText, Network, ListPlus, ClipboardPaste, X,
  AlertTriangle, ShieldCheck, Stamp
} from "lucide-react";
import { toast } from "sonner";
import { PhaseReorderDialog } from "@/components/PhaseReorderDialog";
import { SurveyTab } from "@/components/SurveyTab";
import { SchedulePauseControl } from "@/components/SchedulePauseControl";
import { ScheduleStatusControl } from "@/components/ScheduleStatusControl";
import { PhaseDateShiftDialog } from "@/components/PhaseDateShiftDialog";
import { SignatureLinkDialog, type LinkTarget } from "@/components/SignatureLinkDialog";
import { estaConcluida } from "@/lib/schedule";
import { assinaturaDispensada, assinaturaPendente, COR_PENDENTE_ASSINATURA } from "@/lib/signatureLinks";
import { AVISO_FORA_DO_PRAZO, COR_AVISO, emAndamento, passouDaDataPrevista } from "@/lib/prazos";
import { ClipboardList, ListChecks, ClipboardCheck, Layers, BarChart3 } from "lucide-react";
import { usePermissions } from "@/hooks/usePermissions";
import { supabase } from "@/integrations/supabase/client";
import { asDatabaseRow, looseSupabase } from "@/lib/looseSupabase";
import { AppHeader } from "@/components/AppHeader";
import { SEO } from "@/components/SEO";
import { Button } from "@/components/ui/button";
import { BackButton } from "@/components/BackButton";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  STATUS_LABELS,
  STATUS_COLORS,
  ehCronogramaLivre,
  lerLinhasDeItens,
  tituloDoCronograma,
  remapearDatasPosteriores,
  formatarData,
} from "@/lib/schedule";
import { 
  DropdownMenu, 
  DropdownMenuContent, 
  DropdownMenuItem, 
  DropdownMenuTrigger 
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

type Item = {
  id: string; phase_id: string; position: number; title: string;
  description: string | null; planned_date: string | null; done_date: string | null;
  status: string; assignee: string | null; notes: string | null; delay_reason: string | null;
  training_id: string | null;
  validated_at?: string | null; validated_by?: string | null;
  cancelled_at?: string | null; cancelled_by?: string | null;
  signature_dismissed_at?: string | null;
};
type Phase = { id: string; schedule_id: string; position: number; title: string; description: string | null; items: Item[] };
type Schedule = {
  id: string; client_name: string; client_email: string | null; start_date: string;
  kind?: string | null; title?: string | null; subject?: string | null;
  cadence: string; modality: string; use_team: string[]; status: string;
  workspace_id?: string | null;
  paused_at?: string | null; pause_reason?: string | null;
  observations: string | null; client_observation: string | null; public_token: string | null; accepted_at: string | null; accepted_by: string | null;
  is_default?: boolean | null; delay_reason: string | null;
};
type TrainingLite = {
  id: string; title: string; scheduled_at: string; status: string; client: string | null;
};

/** Módulo: agrupamento de fases acima das etapas (ex.: Faturamento, Financeiro). */
type Module = {
  id: string; schedule_id: string; position: number; title: string; description: string | null;
  planned_start_date: string | null; planned_end_date: string | null; actual_end_date: string | null;
  delay_reason: string | null;
  validated_at?: string | null; validated_by?: string | null;
  cancelled_at?: string | null; cancelled_by?: string | null;
  signature_dismissed_at?: string | null;
  /** Ids das fases deste módulo (pode haver fase em mais de um módulo). */
  phase_ids: string[];
};

export default function ScheduleEditor() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { isAdmin, hasSchedulePermission, hasScreenPermission, loading: roleLoading } = usePermissions();
  const [schedule, setSchedule] = useState<Schedule | null>(null);
  const [phases, setPhases] = useState<Phase[]>([]);
  const [loading, setLoading] = useState(true);
  const [activePhaseId, setActivePhaseId] = useState<string | null>(null);
  const [expandedItems, setExpandedItems] = useState<Record<string, boolean>>({});
  const [pendingOverdueStatus, setPendingOverdueStatus] = useState<Record<string, boolean>>({});
  const [showSettings, setShowSettings] = useState(false);
  const [trainings, setTrainings] = useState<TrainingLite[]>([]);
  const [tab, setTab] = useState<"cronograma" | "levantamento" | "comercial" | "modulos">("cronograma");
  const [commercialAssessmentId, setCommercialAssessmentId] = useState<string | null>(null);
  const [colarAberto, setColarAberto] = useState(false);
  const [remarcarFaseId, setRemarcarFaseId] = useState<string | null>(null);
  /** Módulos (denominação acima das fases) deste cronograma. */
  const [modules, setModules] = useState<Module[]>([]);
  /** Etapas marcadas para remoção em lote, por fase. */
  const [selecionados, setSelecionados] = useState<Record<string, string[]>>({});
  /**
   * Ao alterar a data prevista de uma etapa, abre um diálogo perguntando se as
   * etapas seguintes devem ser reprogramadas. A opção vem SEMPRE DESMARCADA:
   * por padrão, só a data escolhida muda.
   */
  const [reprogramarDialogo, setReprogramarDialogo] = useState<{
    phaseId: string; itemId: string; titulo: string; de: string | null; para: string;
  } | null>(null);
  const [reprogramarMarcado, setReprogramarMarcado] = useState(false);
  const [reprogramando, setReprogramando] = useState(false);
  /** Alvo do diálogo "Link direto de assinatura" (etapa, lote ou módulo). */
  const [linkTarget, setLinkTarget] = useState<LinkTarget | null>(null);
  /** Modal de confirmação "Dispensar pendências de assinatura anteriores". */
  const [dispensarAberto, setDispensarAberto] = useState(false);
  const [dispensando, setDispensando] = useState(false);

  const load = async () => {
    if (!id) return;
    setLoading(true);
    const { data: s, error: e1 } = await supabase.from("implementation_schedules").select("*").eq("id", id).single();
    if (e1) { toast.error(e1.message); return; }
    setSchedule(s as Schedule);
    const { data: ps } = await supabase.from("schedule_phases").select("*").eq("schedule_id", id).order("position", { ascending: true });
    const phaseIds = (ps || []).map((p: any) => p.id);
    const { data: its } = phaseIds.length
      ? await supabase.from("schedule_items").select("*").in("phase_id", phaseIds).order("position", { ascending: true })
      : { data: [] as any };
    
    const byPhase: Record<string, Item[]> = {};
    (its || []).forEach((it: Item) => { 
      (byPhase[it.phase_id] ||= []).push(it); 
    });
    
    // Sort items by position within each phase as a safety measure
    Object.keys(byPhase).forEach(phaseId => {
      byPhase[phaseId].sort((a, b) => (a.position || 0) - (b.position || 0));
    });

    setPhases((ps || []).map((p: any) => ({ ...p, items: byPhase[p.id] || [] })));

    // Módulos (denominação acima das fases) e seus vínculos com as fases.
    const { data: mods } = await supabase
      .from("schedule_modules")
      .select("*")
      .eq("schedule_id", id)
      .order("position", { ascending: true });
    const moduleIds = (mods || []).map((m: any) => m.id);
    const { data: links } = moduleIds.length
      ? await supabase.from("schedule_module_phases").select("module_id, phase_id").in("module_id", moduleIds)
      : { data: [] as any[] };
    const byModule: Record<string, string[]> = {};
    moduleIds.forEach((mid: string) => (byModule[mid] = []));
    (links || []).forEach((l: any) => { (byModule[l.module_id] ||= []).push(l.phase_id); });
    setModules((mods || []).map((m: any) => ({ ...m, phase_ids: byModule[m.id] || [] })));

    setLoading(false);
    if (ps && ps.length && !activePhaseId) setActivePhaseId(ps[0].id);
  };

  useEffect(() => { load(); }, [id]);

  const commercialScheduleId = schedule?.id ?? null;
  const commercialScheduleEligible = schedule ? !ehCronogramaLivre(schedule) : false;
  useEffect(() => {
    if (!commercialScheduleId || !commercialScheduleEligible) {
      setCommercialAssessmentId(null);
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const { data, error } = await looseSupabase
          .from("commercial_assessments")
          .select("id")
          .eq("schedule_id", commercialScheduleId)
          .maybeSingle();
        if (error) throw error;
        const assessmentId = data ? asDatabaseRow(data).id : null;
        if (!cancelled) setCommercialAssessmentId(typeof assessmentId === "string" ? assessmentId : null);
      } catch {
        if (!cancelled) setCommercialAssessmentId(null);
      }
    })();
    return () => { cancelled = true; };
  }, [commercialScheduleId, commercialScheduleEligible]);

  // Load trainings (preferindo as do mesmo cliente)
  useEffect(() => {
    (async () => {
      if (!schedule) return;
      let q = supabase
        .from("trainings")
        .select("id, title, scheduled_at, status, client")
        .order("scheduled_at", { ascending: false })
        .limit(200);
      if (schedule.client_name) q = q.eq("client", schedule.client_name);
      const { data } = await q;
      let list = (data as TrainingLite[]) || [];
      if (list.length === 0) {
        const { data: all } = await supabase
          .from("trainings")
          .select("id, title, scheduled_at, status, client")
          .order("scheduled_at", { ascending: false })
          .limit(200);
        list = (all as TrainingLite[]) || [];
      }
      setTrainings(list);
    })();
  }, [schedule?.id, schedule?.client_name]);

  const finalizeLinkedTraining = async (item: Item) => {
    if (!item.training_id) return;
    if (!await confirmDialog("Finalizar a visita vinculada? Esta etapa também será marcada como concluída.", { destructive: false, confirmLabel: "Finalizar" })) return;
    const { error } = await supabase
      .from("trainings")
      .update({ status: "concluido" })
      .eq("id", item.training_id);
    if (error) return toast.error(error.message);
    toast.success("Visita finalizada — etapa concluída");
    await load();
  };

  /** Data de hoje (yyyy-mm-dd) para avaliar prazo das etapas em andamento. */
  const hojeIso = format(new Date(), "yyyy-MM-dd");

  const progress = useMemo(() => {
    const items = phases.flatMap((p) => p.items).filter((i) => i.status !== "not_applicable");
    const done = items.filter((i) => estaConcluida(i.status)).length;
    return { done, total: items.length, pct: items.length ? Math.round((done / items.length) * 100) : 0 };
  }, [phases]);

  // --- Schedule meta ---
  const canEdit = id ? hasSchedulePermission(id, 'write') : isAdmin;

  const updateSchedule = async (patch: Partial<Schedule>) => {
    if (!canEdit) return toast.error("Sem permissão para alterar este cronograma");
    if (!schedule) return;
    const anterior = schedule;
    const next = { ...schedule, ...patch };
    setSchedule(next);
    // A cópia otimista vale só se o servidor confirmar; `.select("id")` diz se
    // alguma linha foi gravada (o RLS pode descartar a alteração sem erro).
    const { data, error } = await supabase
      .from("implementation_schedules")
      .update(patch as any)
      .eq("id", schedule.id)
      .select("id");
    if (error) {
      setSchedule(anterior);
      toast.error(error.message);
      return;
    }
    if (!data || data.length === 0) {
      setSchedule(anterior);
      toast.error("A alteração não foi salva: o servidor não autorizou. Nada foi alterado.");
    }
  };

  // --- Phases ---
  const addPhase = async () => {
    if (!canEdit) return toast.error("Sem permissão para alterar este cronograma");
    if (!schedule) return;
    const maxPos = phases.length > 0 ? Math.max(...phases.map(p => p.position)) + 1 : 0;
    const { data, error } = await supabase.from("schedule_phases")
      .insert(({ schedule_id: schedule.id, title: "Nova fase", position: maxPos }) as any)
      .select("*").single();
    if (error) return toast.error(error.message);
    setPhases([...phases, { ...(data as any), items: [] }]);
  };
  const updatePhase = async (phaseId: string, patch: Partial<Phase>) => {
    if (!canEdit) return toast.error("Sem permissão para alterar este cronograma");
    const { items, ...dbPatch } = patch as any;
    const { error } = await supabase
      .from("schedule_phases")
      .update(dbPatch)
      .eq("id", phaseId)
      .select("id");
    if (error) {
      toast.error(error.message);
      await load();
      return;
    }
    setPhases((prev) => prev.map((p) => p.id === phaseId ? { ...p, ...patch } : p));
  };
  const removePhase = async (phaseId: string) => {
    if (!canEdit) return toast.error("Sem permissão para alterar este cronograma");
    if (!await confirmDialog("Remover esta fase e todos os itens?")) return;
    const { data, error } = await supabase
      .from("schedule_phases")
      .delete()
      .eq("id", phaseId)
      .select("id");
    if (error) {
      toast.error(error.message);
      await load();
      return;
    }
    if (!data || data.length === 0) {
      // O banco responde "sucesso" mesmo quando o RLS bloqueia a exclusão.
      // Sem conferir as linhas afetadas, a fase sumia da tela mas continuava
      // aparecendo na impressão/PDF — por isso recarregamos e avisamos.
      toast.error(
        "A fase não foi removida: o servidor não autorizou a exclusão. Nada foi apagado — o cronograma foi recarregado.",
      );
      await load();
      return;
    }
    setPhases((prev) => prev.filter((p) => p.id !== phaseId));
  };
  const movePhase = async (idx: number, dir: -1 | 1) => {
    const j = idx + dir;
    if (j < 0 || j >= phases.length) return;
    const next = [...phases];
    [next[idx], next[j]] = [next[j], next[idx]];
    
    // Update local state first for immediate UI feedback
    const updatedPhases = next.map((p, i) => ({ ...p, position: i }));
    handlePhasesReorder(updatedPhases);
  };

  const handlePhasesReorder = async (updatedPhases: Phase[]) => {
    // Sort the phases by their new position to ensure we save them in the correct sequence
    const sortedPhases = [...updatedPhases].sort((a, b) => a.position - b.position);
    setPhases(sortedPhases);
    
    // Persist all positions in a single batch
    const updates = sortedPhases.map((p) =>
      supabase.from("schedule_phases").update({ position: p.position }).eq("id", p.id).select("id"),
    );
    const results = await Promise.all(updates);
    const firstError = results.find(r => r.error)?.error;
    if (firstError) {
      toast.error("Erro ao salvar nova ordem das fases: " + firstError.message);
      load(); // Reload to original state on error
      return;
    }
    if (results.some((r) => !r.data || r.data.length === 0)) {
      toast.error("A nova ordem das fases não foi salva pelo servidor.");
      load();
    }
  };

  // --- Items ---
  /**
   * Preenche o cronograma à mão, de uma vez: cada linha colada vira uma
   * atividade. Se a fase escrita ainda não existe, ela é criada na hora.
   * Formato: "Atividade | responsável | 12/10/2026" (responsável e data opcionais).
   */
  const colarAtividades = async (
    destino: { faseId?: string; tituloFase: string },
    linhas: { title: string; planned_date: string | null; assignee: string | null }[],
  ) => {
    if (!canEdit) {
      toast.error("Sem permissão para alterar este cronograma");
      return;
    }
    if (!schedule || linhas.length === 0) return;

    let alvo = phases.find((p) => p.id === destino.faseId);
    if (!alvo) {
      const maxPos = phases.length > 0 ? Math.max(...phases.map((p) => p.position)) + 1 : 0;
      const titulo = destino.tituloFase.trim() || "Etapas";
      const { data, error } = await supabase
        .from("schedule_phases")
        .insert(({ schedule_id: schedule.id, position: maxPos, title: titulo }) as never)
        .select("*")
        .single();
      if (error) {
        toast.error(error.message);
        return;
      }
      alvo = { ...(data as unknown as Phase), items: [] };
      setPhases((prev) => [...prev, alvo as Phase]);
    }

    const base = alvo.items.length > 0 ? Math.max(...alvo.items.map((i) => i.position)) + 1 : 0;
    const novas = linhas.map((l, i) => ({
      phase_id: alvo!.id,
      position: base + i,
      title: l.title,
      planned_date: l.planned_date,
      assignee: l.assignee,
    }));
    const { data, error } = await supabase.from("schedule_items").insert(novas as never).select("*");
    if (error) {
      toast.error(error.message);
      return;
    }
    const criadas = (data as unknown as Item[]) || [];
    setPhases((prev) => prev.map((p) => (p.id === alvo!.id ? { ...p, items: [...p.items, ...criadas] } : p)));
    setActivePhaseId(alvo.id);
    toast.success(`${criadas.length} atividade(s) adicionada(s) em “${alvo.title}”`);
  };

  const addItem = async (phase: Phase) => {
    if (!canEdit) return toast.error("Sem permissão para alterar este cronograma");
    const maxPos = phase.items.length > 0 ? Math.max(...phase.items.map(i => i.position)) + 1 : 0;
    const { data, error } = await supabase.from("schedule_items")
      .insert(({ phase_id: phase.id, title: "Novo item", position: maxPos }) as any)
      .select("*").single();
    if (error) return toast.error(error.message);
    setPhases((prev) => prev.map((p) => p.id === phase.id ? { ...p, items: [...p.items, data as Item] } : p));
  };
  const updateItem = async (phaseId: string, itemId: string, patch: Partial<Item>) => {
    // Captura a data antiga antes de otimistamente atualizar a tela, para saber
    // se a mudança foi na data prevista (e disparar o remapeamento das posteriores).
    const faseDoItem = phases.find((p) => p.id === phaseId);
    const itemAntigo = faseDoItem?.items.find((i) => i.id === itemId);
    // Se a equipe reabre uma etapa validada por assinatura, a validação sai
    // junto (senão o selo "validado" ficaria pendurado numa etapa reaberta).
    if (
      patch.status !== undefined &&
      patch.status !== "validated" &&
      itemAntigo?.validated_at
    ) {
      patch = { ...patch, validated_at: null, validated_by: null };
    }
    const nextStatus = patch.status ?? itemAntigo?.status;
    const nextDelayReason = patch.delay_reason !== undefined ? patch.delay_reason : itemAntigo?.delay_reason;
    if (nextStatus === "overdue" && !nextDelayReason?.trim()) {
      toast.error("Informe o motivo do atraso antes de salvar esta tarefa como atrasada.");
      return;
    }
    const plannedMudou =
      patch.planned_date !== undefined && patch.planned_date !== (itemAntigo?.planned_date ?? null);
    const dataAntiga = itemAntigo?.planned_date ?? null;
    const tituloItem = itemAntigo?.title || "Etapa";
    if (patch.status !== undefined) {
      setPendingOverdueStatus((current) => {
        const next = { ...current };
        delete next[itemId];
        return next;
      });
    }

    setPhases((prev) => prev.map((p) => p.id === phaseId
      ? { ...p, items: p.items.map((i) => i.id === itemId ? { ...i, ...patch } : i) }
      : p));
    if (!canEdit) return toast.error("Sem permissão para alterar este cronograma");
    const { data, error } = await supabase
      .from("schedule_items")
      .update(patch as any)
      .eq("id", itemId)
      .select("id");
    if (error) { toast.error(error.message); await load(); return; }
    if (!data || data.length === 0) {
      toast.error("Não foi possível salvar esta alteração no servidor.");
      await load();
      return;
    }

    // Ao mudar a data prevista, pergunta se as etapas seguintes devem ser
    // reprogramadas juntas — a opção vem DESMARCADA por padrão. Assim uma data
    // digitada errada nunca arrasta o cronograma inteiro sem querer.
    const novaData = patch.planned_date;
    if (plannedMudou && novaData) {
      setReprogramarMarcado(false);
      setReprogramarDialogo({
        phaseId,
        itemId,
        titulo: tituloItem,
        de: dataAntiga,
        para: novaData,
      });
    }
  };

  /**
   * Lista das etapas para a cascata, com a etapa alterada usando a data
   * ORIGINAL (a tela já mostra a data nova; o delta sai de antiga → nova).
   */
  const listaParaCascata = (itemId: string, dataOriginal: string | null) =>
    phases.flatMap((p, pi) => p.items.map((it) => ({
      id: it.id,
      planned_date: it.id === itemId ? dataOriginal : it.planned_date,
      phase_position: pi,
      item_position: it.position,
    })));

  /** Aplica (ou não) a reprogramação das etapas seguintes, escolhida no diálogo. */
  const confirmarReprogramacao = async () => {
    const alvo = reprogramarDialogo;
    if (!alvo) return;
    if (!canEdit) {
      toast.error("Sem permissão para alterar este cronograma");
      return;
    }
    if (!reprogramarMarcado) {
      setReprogramarDialogo(null);
      toast.success("Data alterada só nesta etapa — as demais não foram mexidas.");
      return;
    }
    setReprogramando(true);
    try {
      const alteracoes = remapearDatasPosteriores(
        listaParaCascata(alvo.itemId, alvo.de),
        alvo.itemId,
        alvo.para,
      );
      if (!alteracoes.length) {
        toast.info("Nenhuma etapa seguinte precisa ser reprogramada.");
        setReprogramarDialogo(null);
        return;
      }
      const resultados = await Promise.all(
        alteracoes.map((a) =>
          supabase.from("schedule_items").update({ planned_date: a.para }).eq("id", a.id).select("id"),
        ),
      );
      const erro = resultados.find((r) => r.error)?.error;
      if (erro) {
        toast.error(`Não foi possível remarcar as datas seguintes: ${erro.message}`);
      } else {
        const gravadas = resultados.filter((r) => (r.data?.length ?? 0) > 0).length;
        if (gravadas < alteracoes.length) {
          toast.warning(`${gravadas} de ${alteracoes.length} data(s) seguinte(s) remarcada(s) — o restante não foi salvo.`);
        } else {
          toast.success(`${gravadas} data(s) seguinte(s) remarcada(s) para evitar sobreposição e fim de semana.`);
        }
      }
      setReprogramarDialogo(null);
      await load();
    } finally {
      setReprogramando(false);
    }
  };

  const changeItemStatus = (phase: Phase, item: Item, status: string) => {
    if (status === "overdue" && !item.delay_reason?.trim()) {
      setPendingOverdueStatus((current) => ({ ...current, [item.id]: true }));
      toast.error("Preencha o motivo do atraso. A tarefa ainda não foi salva como atrasada.");
      return;
    }

    setPendingOverdueStatus((current) => {
      const next = { ...current };
      delete next[item.id];
      return next;
    });
    void updateItem(phase.id, item.id, {
      status,
      done_date: status === "done"
        ? item.done_date || format(new Date(), "yyyy-MM-dd")
        : status === "overdue"
          ? null
          : item.done_date,
    });
  };

  const changeItemNotes = (phase: Phase, item: Item, value: string) => {
    void updateItem(phase.id, item.id, { notes: value || null });
  };

  const changeItemDelayReason = (phase: Phase, item: Item, value: string) => {
    const delay_reason = value || null;
    if (pendingOverdueStatus[item.id] && value.trim()) {
      void updateItem(phase.id, item.id, { delay_reason, status: "overdue", done_date: null });
      return;
    }
    void updateItem(phase.id, item.id, { delay_reason });
  };

  /* --- Módulos (denominação acima das fases) --- */
  const reloadModules = async () => {
    if (!id) return;
    const { data: mods } = await supabase.from("schedule_modules").select("*").eq("schedule_id", id).order("position", { ascending: true });
    const moduleIds = (mods || []).map((m: any) => m.id);
    const { data: links } = moduleIds.length
      ? await supabase.from("schedule_module_phases").select("module_id, phase_id").in("module_id", moduleIds)
      : { data: [] as any[] };
    const byModule: Record<string, string[]> = {};
    moduleIds.forEach((mid: string) => (byModule[mid] = []));
    (links || []).forEach((l: any) => { (byModule[l.module_id] ||= []).push(l.phase_id); });
    setModules((mods || []).map((m: any) => ({ ...m, phase_ids: byModule[m.id] || [] })));
  };

  const addModule = async () => {
    if (!canEdit) return toast.error("Sem permissão para alterar este cronograma");
    if (!schedule) return;
    // Usa a maior posição existente + 1: se algum módulo foi removido, a
    // contagem (`modules.length`) poderia repetir a posição de outro módulo.
    const nextPosition = modules.length ? Math.max(...modules.map((m) => m.position ?? 0)) + 1 : 0;
    const { data, error } = await supabase
      .from("schedule_modules")
      .insert(({ schedule_id: schedule.id, position: nextPosition, title: "Novo módulo" }) as never)
      .select("*")
      .single();
    if (error) return toast.error(error.message);
    setModules((prev) => [...prev, { ...(data as unknown as Module), phase_ids: [] }]);
  };

  const updateModule = async (moduleId: string, patch: Partial<Module>) => {
    setModules((prev) => prev.map((m) => m.id === moduleId ? { ...m, ...patch } : m));
    if (!canEdit) return toast.error("Sem permissão para alterar este cronograma");
    const { data, error } = await supabase.from("schedule_modules").update(patch as any).eq("id", moduleId).select("id");
    if (error) { toast.error(error.message); await reloadModules(); return; }
    if (!data || data.length === 0) { toast.error("A alteração não foi salva pelo servidor."); await reloadModules(); }
  };

  const removeModule = async (moduleId: string) => {
    if (!canEdit) return toast.error("Sem permissão para alterar este cronograma");
    if (!await confirmDialog("Remover este módulo? As fases continuam no cronograma (só o agrupamento sai).")) return;
    const { data, error } = await supabase.from("schedule_modules").delete().eq("id", moduleId).select("id");
    if (error) { toast.error(error.message); await reloadModules(); return; }
    if (!data || data.length === 0) {
      toast.error("O módulo não foi removido: o servidor não autorizou a exclusão.");
      await reloadModules();
      return;
    }
    setModules((prev) => prev.filter((m) => m.id !== moduleId));
  };

  const togglePhaseInModule = async (moduleId: string, phaseId: string) => {
    if (!canEdit) return toast.error("Sem permissão para alterar este cronograma");
    const mod = modules.find((m) => m.id === moduleId);
    if (!mod) return;
    if (mod.phase_ids.includes(phaseId)) {
      const { error } = await supabase.from("schedule_module_phases").delete().eq("module_id", moduleId).eq("phase_id", phaseId);
      if (error) return toast.error(error.message);
      setModules((prev) => prev.map((m) => m.id === moduleId ? { ...m, phase_ids: m.phase_ids.filter((p) => p !== phaseId) } : m));
    } else {
      const { error } = await supabase
        .from("schedule_module_phases")
        .insert(({ module_id: moduleId, phase_id: phaseId, position: mod.phase_ids.length }) as never);
      if (error) return toast.error(error.message);
      setModules((prev) => prev.map((m) => m.id === moduleId ? { ...m, phase_ids: [...m.phase_ids, phaseId] } : m));
    }
  };

  /** Progresso (concluído/total) das etapas das fases de um módulo. */
  const moduleProgress = (mod: Module) => {
    const itens = phases
      .filter((p) => mod.phase_ids.includes(p.id))
      .flatMap((p) => p.items)
      .filter((i) => i.status !== "not_applicable");
    const done = itens.filter((i) => estaConcluida(i.status)).length;
    return { done, total: itens.length, pct: itens.length ? Math.round((done / itens.length) * 100) : 0 };
  };

  /** Apaga etapas de uma vez e confirma no servidor que elas saíram mesmo. */
  const removeItems = async (phaseId: string, itemIds: string[]) => {
    if (!canEdit) return toast.error("Sem permissão para alterar este cronograma");
    if (itemIds.length === 0) return;
    const { data, error } = await (supabase.rpc as any)("schedule_items_delete", { _ids: itemIds });
    if (error) {
      toast.error(error.message);
      await load();
      return;
    }
    const apagadas = typeof data === "number" ? data : Number(data) || 0;
    if (apagadas === 0) {
      toast.error(
        "Nada foi apagado: o servidor não autorizou a exclusão. O cronograma foi recarregado.",
      );
      await load();
      return;
    }
    setPhases((prev) =>
      prev.map((p) =>
        p.id === phaseId ? { ...p, items: p.items.filter((i) => !itemIds.includes(i.id)) } : p,
      ),
    );
    setSelecionados({});
    if (apagadas < itemIds.length) {
      toast.warning(`${apagadas} de ${itemIds.length} etapa(s) removida(s). O restante foi mantido.`);
      await load();
    } else {
      toast.success(itemIds.length > 1 ? `${apagadas} etapas removidas` : "Etapa removida");
    }
  };
  const removeItem = async (phaseId: string, itemId: string) => {
    if (!canEdit) return toast.error("Sem permissão para alterar este cronograma");
    await removeItems(phaseId, [itemId]);
  };
  /** Botão "Remover" dos detalhes da etapa: confirma antes de apagar. */
  const confirmarRemocaoDaEtapa = async (phaseId: string, itemId: string) => {
    if (!await confirmDialog("Remover esta etapa do cronograma? Ela também sai da impressão/PDF.")) return;
    await removeItem(phaseId, itemId);
  };
  const selecionadosDaFase = (phaseId: string) => selecionados[phaseId] ?? [];
  const alternarSelecao = (phaseId: string, itemId: string) =>
    setSelecionados((s) => {
      const atuais = s[phaseId] ?? [];
      const proximos = atuais.includes(itemId)
        ? atuais.filter((id) => id !== itemId)
        : [...atuais, itemId];
      return { ...s, [phaseId]: proximos };
    });
  const limparSelecao = (phaseId: string) => setSelecionados((s) => ({ ...s, [phaseId]: [] }));
  /** Etapas selecionadas na fase que podem virar um lote de assinatura. */
  const selecionadosParaAssinatura = (phase: Phase) => {
    const ids = selecionadosDaFase(phase.id);
    return phase.items.filter(
      (it) => ids.includes(it.id) && it.status !== "not_applicable" && !it.cancelled_at && !it.validated_at,
    );
  };
  /** Pendências de assinatura existentes AGORA (etapas 'done' e módulos finalizados). */
  const pendenciasDeAssinatura = useMemo(() => {
    const itens = phases.flatMap((p) => p.items).filter((it) => assinaturaPendente(it));
    const mods = modules.filter((m) => {
      if (m.validated_at || m.cancelled_at || m.signature_dismissed_at) return false;
      const itensDoModulo = phases
        .filter((p) => m.phase_ids.includes(p.id))
        .flatMap((p) => p.items)
        .filter((it) => it.status !== "not_applicable");
      if (itensDoModulo.length === 0) return Boolean(m.actual_end_date);
      return itensDoModulo.every((it) => estaConcluida(it.status));
    });
    return { itens, modulos: mods, total: itens.length + mods.length };
  }, [phases, modules]);

  /**
   * Dispensa as pendências de assinatura que já existem (até este clique).
   * Não desliga o fluxo: etapas concluídas / módulos finalizados DEPOIS
   * continuam gerando pendência normalmente.
   */
  const dispensarPendenciasDeAssinatura = async () => {
    if (!canEdit) return toast.error("Sem permissão para alterar este cronograma");
    if (!schedule) return;
    setDispensando(true);
    try {
      const { data, error } = await supabase.rpc("dismiss_schedule_signature_pending", {
        _schedule_id: schedule.id,
      });
      if (error) {
        toast.error(error.message);
        return;
      }
      const r = (data || {}) as { items?: number; modules?: number; total?: number };
      const total = r.total ?? ((r.items || 0) + (r.modules || 0));
      toast.success(
        total === 0
          ? "Nenhuma pendência de assinatura para dispensar"
          : `${total} pendência(s) de assinatura anterior(es) dispensada(s)`,
      );
      setDispensarAberto(false);
      await load();
    } finally {
      setDispensando(false);
    }
  };

  const abrirLinkParaLote = (phase: Phase) => {
    const itens = selecionadosParaAssinatura(phase);
    if (itens.length === 0) {
      toast.error("Selecione ao menos uma etapa válida (não validada, não cancelada e aplicável).");
      return;
    }
    setLinkTarget({
      kind: itens.length === 1 ? "item" : "batch",
      ids: itens.map((it) => it.id),
      titulo: itens.length === 1 ? itens[0].title || "Etapa" : `${phase.title} — ${itens.length} etapas`,
    });
  };
  const removerSelecionadas = async (phase: Phase) => {
    const ids = selecionadosDaFase(phase.id);
    if (!ids.length) return;
    if (!await confirmDialog(`Remover ${ids.length} etapa(s) selecionada(s)? Elas também saem da impressão/PDF.`)) return;
    await removeItems(phase.id, ids);
  };
  const duplicateItem = async (phase: Phase, item: Item) => {
    const { data, error } = await supabase.from("schedule_items")
      .insert(({
        phase_id: phase.id, title: item.title + " (cópia)", description: item.description,
        planned_date: item.planned_date, assignee: item.assignee, notes: item.notes,
        position: phase.items.length,
      }) as any)
      .select("*").single();
    if (error) return toast.error(error.message);
    setPhases((prev) => prev.map((p) => p.id === phase.id ? { ...p, items: [...p.items, data as Item] } : p));
  };
  const moveItem = async (phase: Phase, idx: number, dir: -1 | 1) => {
    const j = idx + dir;
    if (j < 0 || j >= phase.items.length) return;
    const nextItems = [...phase.items];
    [nextItems[idx], nextItems[j]] = [nextItems[j], nextItems[idx]];
    
    // Update items with their new positions
    const updatedItems = nextItems.map((it, i) => ({ ...it, position: i }));
    
    // Update local state first for immediate UI feedback
    setPhases((prev) => prev.map((p) => p.id === phase.id ? { ...p, items: updatedItems } : p));
    
    // Persist all item positions for this phase
    const updates = updatedItems.map((it) =>
      supabase.from("schedule_items").update({ position: it.position }).eq("id", it.id).select("id"),
    );
    const results = await Promise.all(updates);
    const firstError = results.find(r => r.error)?.error;
    if (firstError) {
      toast.error("Erro ao salvar ordem dos itens: " + firstError.message);
      await load();
      return;
    }
    if (results.some((r) => !r.data || r.data.length === 0)) {
      toast.error("A ordem das etapas não foi salva pelo servidor.");
      await load();
    }
  };

  const copyPublicLink = async () => {
    if (!schedule?.public_token) return;
    const url = publicUrl(`/c/${schedule.public_token}`);
    await navigator.clipboard.writeText(url);
    toast.success("Link copiado");
  };

  const exportCsv = () => {
    if (!schedule) return;
    const rows = [["Fase", "Item", "Data prevista", "Data conclusão", "Status", "Responsável", "Observações"]];
    phases.forEach((p) => p.items.forEach((i) => {
      rows.push([p.title, i.title, i.planned_date || "", i.done_date || "", STATUS_LABELS[i.status] || i.status, i.assignee || "", (i.notes || "").replace(/\n/g, " ")]);
    }));
    const csv = rows.map((r) => r.map((c) => `"${(c || "").replace(/"/g, '""')}"`).join(",")).join("\n");
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = `cronograma-${tituloDoCronograma(schedule)}.csv`; a.click();
    URL.revokeObjectURL(url);
  };

  if (roleLoading) return <div className="p-8 text-center text-muted-foreground">Carregando permissões...</div>;
  if (id && !hasSchedulePermission(id)) {
    return (
      <div className="min-h-screen bg-background">
        <AppHeader />
        <main className="max-w-3xl mx-auto px-4 py-20 text-center">
          <BackButton to="/cronogramas" />
          <div className="mt-6 p-8 rounded-2xl border border-border bg-card/60">
            <h1 className="text-2xl font-semibold">Acesso Restrito</h1>
            <p className="text-muted-foreground mt-2">Apenas administradores podem editar cronogramas.</p>
          </div>
        </main>
      </div>
    );
  }

  if (loading || !schedule) {
    return (
      <div className="min-h-screen bg-background">
        <AppHeader />
        <div className="max-w-5xl mx-auto px-4 py-10 text-sm text-muted-foreground">Carregando…</div>
      </div>
    );
  }

  const livre = ehCronogramaLivre(schedule);
  const nome = tituloDoCronograma(schedule);

  return (
    <div className="min-h-screen bg-background">
      <SEO
        title={`${nome} — cronograma TreinaCheck`}
        description={
          livre
            ? `Cronograma de ${schedule.subject || "atividades"} — ${nome}.`
            : `Cronograma de implantação ERP USE para ${nome}.`
        }
        path={`/cronogramas/${schedule.id}`}
      />
      <AppHeader />
      <main className="max-w-7xl mx-auto px-3 sm:px-6 py-4 sm:py-6 space-y-4 sm:space-y-5">
        <SchedulePauseControl part="banner" schedule={schedule} items={phases.flatMap((p) => p.items)} canEdit={canEdit} onChanged={load} />
        {/* Toolbar */}
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 flex-1">
            <BackButton to="/cronogramas" />
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-semibold truncate flex items-center gap-2">
                {livre && (
                  <span className="inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full bg-violet-500/10 text-violet-700 dark:text-violet-300 shrink-0">
                    <ListPlus className="h-3 w-3" /> Livre{schedule.subject ? ` · ${schedule.subject}` : ""}
                  </span>
                )}
                <span className="truncate">{nome}</span>
              </h1>
              <p className="text-[11px] sm:text-xs text-muted-foreground truncate">
                {formatarData(schedule.start_date, "d MMM yyyy", schedule.start_date)}
                {!livre && <> · {schedule.cadence} · {schedule.modality}</>}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1 sm:gap-1.5">
            <ScheduleStatusControl
              schedule={schedule}
              items={phases.flatMap((p) => p.items)}
              canEdit={canEdit}
              onChanged={load}
            />
            <SchedulePauseControl part="button" schedule={schedule} items={phases.flatMap((p) => p.items)} canEdit={canEdit} onChanged={load} />
            <Button variant="ghost" size="sm" className="px-2 sm:px-3" onClick={() => navigate(`/cronogramas/${schedule.id}/visualizar`)}>
              <Network className="h-4 w-4" /> <span className="hidden sm:inline">Organograma</span>
            </Button>
            <Button variant="ghost" size="sm" className="px-2 sm:px-3" onClick={() => navigate(`/relatorios?tab=clientes&client=${encodeURIComponent(schedule.client_name)}`)} title={`Abrir o relatório de ${schedule.client_name}`}>
              <BarChart3 className="h-4 w-4" /> <span className="hidden sm:inline">Relatório</span>
            </Button>
            {canEdit && (
              <Button variant="ghost" size="sm" className="px-2 sm:px-3" onClick={() => setColarAberto(true)}>
                <ClipboardPaste className="h-4 w-4" /> <span className="hidden sm:inline">Colar lista</span>
              </Button>
            )}
            {canEdit && (
              <Button
                variant={pendenciasDeAssinatura.total > 0 ? "secondary" : "ghost"}
                size="sm"
                className="px-2 sm:px-3"
                disabled={pendenciasDeAssinatura.total === 0}
                onClick={() => setDispensarAberto(true)}
                title={
                  pendenciasDeAssinatura.total > 0
                    ? "Dispensar as pendências de assinatura antigas (já existentes). Novas etapas concluídas continuam gerando pendência."
                    : "Nenhuma pendência de assinatura para dispensar neste momento."
                }
                style={
                  pendenciasDeAssinatura.total > 0
                    ? { backgroundColor: `${COR_PENDENTE_ASSINATURA}1F`, color: COR_PENDENTE_ASSINATURA, border: `1px solid ${COR_PENDENTE_ASSINATURA}66` }
                    : undefined
                }
              >
                <Stamp className="h-4 w-4" />
                <span className="sm:hidden">Dispensar ({pendenciasDeAssinatura.total})</span>
                <span className="hidden sm:inline">Dispensar pendências anteriores ({pendenciasDeAssinatura.total})</span>
              </Button>
            )}
            {canEdit && (
              <Button variant="ghost" size="sm" className="px-2 sm:px-3" onClick={() => setShowSettings((s) => !s)}>
                <Settings2 className="h-4 w-4" /> <span className="hidden sm:inline">Detalhes</span>
              </Button>
            )}
            {!livre && (
              <Button variant="ghost" size="sm" className="px-2 sm:px-3" onClick={copyPublicLink}>
                <Link2 className="h-4 w-4" /> <span className="hidden sm:inline">Link</span>
              </Button>
            )}
            <Button variant="ghost" size="sm" className="px-2 sm:px-3" onClick={exportCsv}>
              <Download className="h-4 w-4" /> <span className="hidden sm:inline">CSV</span>
            </Button>
            
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="sm" className="px-2 sm:px-3">
                  <Printer className="h-4 w-4" /> <span className="hidden sm:inline">PDF</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => navigate(`/cronogramas/${schedule.id}/imprimir`)}>
                  <Printer className="mr-2 h-4 w-4" />
                  Com datas
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => navigate(`/cronogramas/${schedule.id}/imprimir?dates=false`)}>
                  <FileText className="mr-2 h-4 w-4" />
                  Sem datas
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            {!livre && (
              <Link to={`/cronogramas/${schedule.id}/termo`}>
                <Button
                  variant={progress.pct === 100 ? "default" : "ghost"}
                  size="sm"
                  className="px-2 sm:px-3"
                  title="Termo de passagem para o Suporte"
                >
                  <Handshake className="h-4 w-4" />
                  <span className="hidden sm:inline">Termo p/ Suporte</span>
                </Button>
              </Link>
            )}
          </div>
        </div>

        {/* Alerta de pendências de assinatura antigas (dispensa manual) */}
        {pendenciasDeAssinatura.total > 0 && (
          <section
            className="flex flex-wrap items-center gap-3 rounded-xl px-3 py-2.5 sm:px-4"
            style={{
              backgroundColor: `${COR_PENDENTE_ASSINATURA}14`,
              border: `1px solid ${COR_PENDENTE_ASSINATURA}66`,
            }}
            aria-live="polite"
          >
            <AlertTriangle
              className="h-4 w-4 shrink-0"
              style={{ color: COR_PENDENTE_ASSINATURA }}
              aria-hidden="true"
            />
            <div className="min-w-0 flex-1 basis-52 text-xs leading-5 sm:text-sm">
              <p className="font-semibold text-foreground">
                {pendenciasDeAssinatura.total} {pendenciasDeAssinatura.total === 1 ? "pendência" : "pendências"} de assinatura{" "}
                {pendenciasDeAssinatura.total === 1 ? "anterior" : "anteriores"}
              </p>
              <p className="text-muted-foreground">
                {pendenciasDeAssinatura.itens.length} etapa(s) concluída(s)
                {pendenciasDeAssinatura.modulos.length > 0
                  ? ` · ${pendenciasDeAssinatura.modulos.length} módulo(s) finalizado(s)`
                  : ""}{" "}
                aguardando assinatura do cliente.
              </p>
            </div>
            {canEdit ? (
              <Button
                size="sm"
                onClick={() => setDispensarAberto(true)}
                style={{ backgroundColor: COR_PENDENTE_ASSINATURA, color: "#1C1917" }}
                title="Dispensar as pendências de assinatura antigas (já existentes), sem exigir assinatura do cliente e sem desligar a assinatura para o futuro."
              >
                <Stamp className="mr-1.5 h-4 w-4" />
                Dispensar pendências anteriores ({pendenciasDeAssinatura.total})
              </Button>
            ) : (
              <span className="text-[11px] text-muted-foreground">
                Somente quem pode editar o cronograma pode dispensar.
              </span>
            )}
          </section>
        )}

        {/* Global progress strip */}
        <div className="space-y-1.5">
          <div className="flex justify-between text-xs">
            <span className="text-muted-foreground">Progresso geral</span>
            <span className="font-medium">{progress.done}/{progress.total} · {progress.pct}%</span>
          </div>
          <div className="h-1.5 rounded-full bg-muted overflow-hidden">
            <div className="h-full bg-primary transition-all" style={{ width: `${progress.pct}%` }} />
          </div>
          {schedule.accepted_at && (
            <p className="text-xs text-emerald-700 dark:text-emerald-400">
              ✓ Aceito por {schedule.accepted_by} em {formatarData(schedule.accepted_at, "d MMM yyyy HH:mm")}
            </p>
          )}
        </div>

        {/* Collapsible settings */}
        {showSettings && (
          <Card>
            <CardContent className="p-5 grid sm:grid-cols-2 gap-4">
              {livre ? (
                <>
                  <div className="space-y-1.5">
                    <label className="text-xs uppercase tracking-wider text-muted-foreground">Título do cronograma</label>
                    <Input
                      value={schedule.title || ""}
                      onChange={(e) => updateSchedule({ title: e.target.value, client_name: e.target.value })}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs uppercase tracking-wider text-muted-foreground">Assunto</label>
                    <Input
                      value={schedule.subject || ""}
                      onChange={(e) => updateSchedule({ subject: e.target.value })}
                      placeholder="Obra, Evento, Manutenção…"
                    />
                  </div>
                </>
              ) : (
                <div className="space-y-1.5 sm:col-span-2">
                  <label className="text-xs uppercase tracking-wider text-muted-foreground">Cliente</label>
                  <Input value={schedule.client_name} onChange={(e) => updateSchedule({ client_name: e.target.value })} />
                </div>
              )}
              <div className="space-y-1.5">
                <label className="text-xs uppercase tracking-wider text-muted-foreground">Início</label>
                <Input type="date" value={schedule.start_date} onChange={(e) => updateSchedule({ start_date: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs uppercase tracking-wider text-muted-foreground">Email cliente</label>
                <Input type="email" value={schedule.client_email || ""} onChange={(e) => updateSchedule({ client_email: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs uppercase tracking-wider text-muted-foreground">Cadência</label>
                <select value={schedule.cadence} onChange={(e) => updateSchedule({ cadence: e.target.value })}
                  className="w-full h-10 rounded-md border border-input bg-background px-3 text-sm">
                  <option value="semanal">Semanal</option>
                  <option value="quinzenal">Quinzenal</option>
                  <option value="mensal">Mensal</option>
                  <option value="customizada">Customizada</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs uppercase tracking-wider text-muted-foreground">Modalidade</label>
                <select value={schedule.modality} onChange={(e) => updateSchedule({ modality: e.target.value })}
                  className="w-full h-10 rounded-md border border-input bg-background px-3 text-sm">
                  <option value="presencial">Presencial</option>
                  <option value="remoto">Remoto</option>
                  <option value="hibrido">Híbrido</option>
                </select>
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <label className="text-xs uppercase tracking-wider text-muted-foreground">Equipe Use Sistemas</label>
                <Input value={schedule.use_team.join(", ")} onChange={(e) =>
                  updateSchedule({ use_team: e.target.value.split(",").map((s) => s.trim()).filter(Boolean) })} />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <label className="text-xs uppercase tracking-wider text-muted-foreground">{livre ? "Descrição do cronograma" : "Observações internas da equipe"}</label>
                <Textarea rows={4} value={schedule.observations || ""}
                  onChange={(e) => updateSchedule({ observations: e.target.value })} />
              </div>
            </CardContent>
          </Card>
        )}

        {/* Abas: cronograma / levantamento de processos */}
        <div className="flex gap-1 border-b border-border">
          <button
            onClick={() => setTab("cronograma")}
            className={`px-3 py-2 text-sm font-medium border-b-2 -mb-px flex items-center gap-1.5 transition-colors ${
              tab === "cronograma" ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            <ListChecks className="h-4 w-4" /> Cronograma
          </button>
          {!livre && (
            <button
              onClick={() => setTab("modulos")}
              className={`px-3 py-2 text-sm font-medium border-b-2 -mb-px flex items-center gap-1.5 transition-colors ${
                tab === "modulos" ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"
              }`}
            >
              <Layers className="h-4 w-4" /> Módulos
            </button>
          )}
          {!livre && (
            <button
              onClick={() => setTab("levantamento")}
              className={`px-3 py-2 text-sm font-medium border-b-2 -mb-px flex items-center gap-1.5 transition-colors ${
                tab === "levantamento" ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"
              }`}
            >
              <ClipboardList className="h-4 w-4" /> Levantamento
            </button>
          )}
          {!livre && (isAdmin || hasScreenPermission("commercial_assessments", "read") || hasScreenPermission("commercial_assessments", "write") || hasScreenPermission("commercial_assessments_review", "read") || hasScreenPermission("commercial_assessments_review", "write") || hasSchedulePermission(schedule.id, "read")) && (
            <button
              onClick={() => setTab("comercial")}
              className={`px-3 py-2 text-sm font-medium border-b-2 -mb-px flex items-center gap-1.5 transition-colors ${
                tab === "comercial" ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"
              }`}
            >
              <ClipboardCheck className="h-4 w-4" /> Levantamento Comercial
            </button>
          )}
        </div>

        {tab === "levantamento" && (
          <SurveyTab scheduleId={schedule.id} clientName={schedule.client_name} canEdit={canEdit} />
        )}

        {tab === "comercial" && (
          <Card>
            <CardContent className="flex flex-wrap items-center justify-between gap-4 p-5">
              <div>
                <h2 className="font-semibold">Levantamento Comercial de {schedule.client_name}</h2>
                <p className="mt-1 max-w-2xl text-sm text-muted-foreground">Consulte os dados da contratação, empresas, integrações, migração e pendências antes de organizar o cronograma.</p>
              </div>
              {(commercialAssessmentId || canEdit || hasScreenPermission("commercial_assessments", "write")) ? (
                <Button variant="outline" onClick={() => navigate(commercialAssessmentId ? `/levantamento-comercial/${commercialAssessmentId}` : `/levantamento-comercial/novo?cronograma=${schedule.id}`)}>
                  {commercialAssessmentId ? "Abrir levantamento" : "Criar levantamento"}
                </Button>
              ) : <div className="text-sm text-muted-foreground">Nenhum levantamento vinculado. Solicite acesso comercial para criá-lo.</div>}
            </CardContent>
          </Card>
        )}

        {tab === "cronograma" && (<>
        {/* Mobile phase tabs (horizontal scroll) */}
        <div className="lg:hidden -mx-3 px-3">
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-2">
              <h2 className="text-xs uppercase tracking-wider text-muted-foreground font-semibold">Fases</h2>
              <PhaseReorderDialog phases={phases} onReorder={handlePhasesReorder} />
            </div>
            <Button onClick={addPhase} variant="ghost" size="sm" className="h-7 px-2 text-xs">
              <Plus className="h-3.5 w-3.5" /> Nova
            </Button>
          </div>
          <div className="flex gap-2 overflow-x-auto pb-2 snap-x snap-mandatory -mx-3 px-3 scrollbar-none">
            {phases.map((phase, pi) => {
              const total = phase.items.filter((i) => i.status !== "not_applicable").length;
              const done = phase.items.filter((i) => estaConcluida(i.status)).length;
              const pct = total ? Math.round((done / total) * 100) : 0;
              const isActive = phase.id === activePhaseId;
              const isComplete = total > 0 && done === total;
              return (
                <button
                  key={phase.id}
                  onClick={() => setActivePhaseId(phase.id)}
                  className={`shrink-0 snap-start rounded-lg border px-3 py-2 min-w-[160px] max-w-[200px] text-left transition-colors ${
                    isActive ? "border-primary bg-primary/5" : "border-border bg-card"
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <div className={`shrink-0 w-6 h-6 rounded-full grid place-items-center text-xs font-mono ${
                      isComplete ? "bg-primary text-primary-foreground" :
                      isActive ? "border border-primary text-primary" : "border border-border text-muted-foreground"
                    }`}>
                      {isComplete ? <CheckCircle2 className="h-3.5 w-3.5" /> : String(pi + 1).padStart(2, "0")}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-medium truncate">{phase.title}</p>
                      <p className="text-xs text-muted-foreground">{done}/{total}</p>
                    </div>
                  </div>
                  <div className="mt-1.5 h-1 rounded-full bg-muted overflow-hidden">
                    <div className="h-full bg-primary transition-all" style={{ width: `${pct}%` }} />
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Two-column: phases sidebar + active phase */}
        <div className="grid lg:grid-cols-[280px_1fr] gap-5">
          {/* Phase stepper — desktop only */}
          <aside className="hidden lg:block space-y-2 lg:sticky lg:top-4 lg:self-start">
            <div className="flex items-center justify-between px-1">
              <h2 className="text-xs uppercase tracking-wider text-muted-foreground font-semibold">Fases</h2>
              <div className="flex items-center gap-1">
                <PhaseReorderDialog phases={phases} onReorder={handlePhasesReorder} />
                <span className="text-xs text-muted-foreground">{phases.length}</span>
              </div>
            </div>
            <nav className="space-y-1">
              {phases.map((phase, pi) => {
                const total = phase.items.filter((i) => i.status !== "not_applicable").length;
                const done = phase.items.filter((i) => estaConcluida(i.status)).length;
                const pct = total ? Math.round((done / total) * 100) : 0;
                const isActive = phase.id === activePhaseId;
                const isComplete = total > 0 && done === total;
                return (
                  <button
                    key={phase.id}
                    onClick={() => setActivePhaseId(phase.id)}
                    className={`w-full text-left rounded-lg border px-3 py-2.5 transition-colors ${
                      isActive ? "border-primary bg-primary/5" : "border-border hover:bg-muted/50"
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <div className={`shrink-0 w-7 h-7 rounded-full grid place-items-center text-xs font-mono ${
                        isComplete ? "bg-primary text-primary-foreground" :
                        isActive ? "border border-primary text-primary" : "border border-border text-muted-foreground"
                      }`}>
                        {isComplete ? <CheckCircle2 className="h-4 w-4" /> : String(pi + 1).padStart(2, "0")}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium truncate">{phase.title}</p>
                        <p className="text-[11px] text-muted-foreground">{done}/{total} concluídos</p>
                      </div>
                    </div>
                    <div className="mt-2 h-1 rounded-full bg-muted overflow-hidden">
                      <div className="h-full bg-primary transition-all" style={{ width: `${pct}%` }} />
                    </div>
                  </button>
                );
              })}
            </nav>
            {canEdit && (
              <>
                <Button onClick={addPhase} variant="outline" size="sm" className="w-full">
                  <Plus className="h-4 w-4" /> Nova fase
                </Button>
                <Button onClick={() => setColarAberto(true)} variant="ghost" size="sm" className="w-full">
                  <ClipboardPaste className="h-4 w-4" /> Colar várias atividades
                </Button>
              </>
            )}
          </aside>

          {/* Active phase panel */}
          <section>
            {(() => {
              const phase = phases.find((p) => p.id === activePhaseId);
              const pi = phases.findIndex((p) => p.id === activePhaseId);
              if (!phase) return (
                <Card><CardContent className="p-10 text-center space-y-3">
                  <p className="text-sm text-muted-foreground">
                    {ehCronogramaLivre(schedule)
                      ? "Cronograma em branco — nada aqui ainda. Crie a primeira fase (bloco de etapas) e vá preenchendo."
                      : "Selecione ou crie uma fase."}
                  </p>
                  {canEdit && (
                    <div className="flex flex-wrap justify-center gap-2">
                      <Button onClick={addPhase} variant="outline" size="sm">
                        <Plus className="h-4 w-4" /> Criar primeira fase
                      </Button>
                      <Button onClick={() => setColarAberto(true)} variant="ghost" size="sm">
                        <ClipboardPaste className="h-4 w-4" /> Colar lista de atividades
                      </Button>
                    </div>
                  )}
                </CardContent></Card>
              );
              return (
                <Card>
                  <CardContent className="p-3 sm:p-5 space-y-4">
                    {/* Phase header */}
                    <div className="flex items-center gap-1 sm:gap-2 pb-3 border-b border-border">
                      <span className="text-xs font-mono text-muted-foreground shrink-0">{String(pi + 1).padStart(2, "0")}</span>
                      <Input value={phase.title} onChange={(e) => updatePhase(phase.id, { title: e.target.value })}
                        disabled={!canEdit}
                        className="font-semibold text-sm sm:text-base border-0 shadow-none px-2 focus-visible:ring-1 -ml-2 min-w-0 flex-1" />
                      {canEdit && (
                        <>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-8 shrink-0 px-2"
                            onClick={() => setRemarcarFaseId(phase.id)}
                            title="Remarcar as datas de todas as etapas desta fase"
                          >
                            <CalendarClock className="h-4 w-4" />
                            <span className="hidden sm:inline ml-1.5">Datas</span>
                          </Button>
                          <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0" onClick={() => movePhase(pi, -1)} disabled={pi === 0}>
                            <ArrowUp className="h-4 w-4" />
                          </Button>
                          <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0" onClick={() => movePhase(pi, 1)} disabled={pi === phases.length - 1}>
                            <ArrowDown className="h-4 w-4" />
                          </Button>
                          <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive shrink-0" onClick={() => removePhase(phase.id)}>
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </>
                      )}
                    </div>

                    {/* Ações das etapas selecionadas para remoção */}
                    {canEdit && selecionadosDaFase(phase.id).length > 0 && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2">
                        <span className="text-xs text-foreground">
                          <strong>{selecionadosDaFase(phase.id).length}</strong> etapa(s) selecionada(s)
                        </span>
                        <div className="flex flex-wrap items-center gap-1">
                          <Button variant="ghost" size="sm" onClick={() => limparSelecao(phase.id)}>
                            Limpar seleção
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => abrirLinkParaLote(phase)}
                            title="Gerar um link para o cliente assinar todas as etapas selecionadas"
                          >
                            <Stamp className="h-3.5 w-3.5" /> Gerar link em lote ({selecionadosParaAssinatura(phase).length})
                          </Button>
                          <Button
                            variant="destructive"
                            size="sm"
                            onClick={() => void removerSelecionadas(phase)}
                          >
                            <Trash2 className="h-3.5 w-3.5" /> Remover selecionadas
                          </Button>
                        </div>
                      </div>
                    )}

                    {/* Items list */}
                    <ul className="divide-y divide-border -mx-2">
                      {phase.items.map((item, ii) => {
                        const open = expandedItems[item.id];
                        const StatusIcon =
                          item.status === "done" ? CheckCircle2 :
                          item.status === "validated" ? ShieldCheck :
                          item.status === "overdue" ? AlertTriangle :
                          item.status === "in_progress" ? Clock :
                          item.status === "blocked" ? Ban :
                          item.status === "rescheduled" ? CalendarClock :
                          item.status === "not_applicable" ? Ban : Circle;
                        return (
                          <li key={item.id} className="px-2 py-2.5">
                            {/* Compact row */}
                            <div className="flex items-start sm:items-center gap-2">
                              {canEdit && (
                                <input
                                  type="checkbox"
                                  checked={selecionadosDaFase(phase.id).includes(item.id)}
                                  onChange={() => alternarSelecao(phase.id, item.id)}
                                  className="mt-1.5 sm:mt-0 h-4 w-4 shrink-0 rounded border-input accent-primary"
                                  title="Selecionar para remover ou enviar para assinatura"
                                  aria-label={`Selecionar “${item.title}”`}
                                />
                              )}
                              <button
                                onClick={async () => {
                                  if (item.status === "validated" && !(await confirmDialog("Esta etapa foi validada por assinatura do cliente. Reabrir como pendente?", { destructive: false, confirmLabel: "Reabrir" }))) return;
                                  const concluida = estaConcluida(item.status);
                                  updateItem(phase.id, item.id, {
                                    status: concluida ? "pending" : "done",
                                    done_date: concluida ? null : format(new Date(), "yyyy-MM-dd"),
                                  });
                                }}
                                className="shrink-0 p-1 rounded hover:bg-muted mt-0.5 sm:mt-0"
                                title={item.status === "validated" ? "Validado por assinatura — clique para reabrir" : estaConcluida(item.status) ? "Reabrir como pendente" : "Marcar concluído"}
                              >
                                <StatusIcon
                                  className={`h-5 w-5 ${item.status === "overdue" ? "text-[#DC2626]" : item.status === "validated" ? "text-[#16A34A]" : item.status === "done" ? "text-primary" : "text-muted-foreground"}`}
                                />
                              </button>
                              <button
                                onClick={() => setExpandedItems((s) => ({ ...s, [item.id]: !s[item.id] }))}
                                className="flex-1 min-w-0 flex flex-wrap items-center gap-x-2 gap-y-1 text-left group"
                              >
                                <span className={`flex-1 min-w-0 basis-full sm:basis-0 truncate text-sm ${estaConcluida(item.status) ? "line-through text-muted-foreground" : ""}`}>
                                  {item.title || <span className="italic text-muted-foreground">Sem título</span>}
                                </span>
                                {item.planned_date && (
                                  <span className="text-[11px] sm:text-xs text-muted-foreground tabular-nums">
                                    {formatarData(item.planned_date, "d MMM", item.planned_date)}
                                  </span>
                                )}
                                {item.training_id && (() => {
                                  const t = trainings.find((x) => x.id === item.training_id);
                                  if (!t) return (
                                    <span className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded bg-primary/10 text-primary">
                                      <Link2 className="h-3 w-3" /> Visita
                                    </span>
                                  );
                                  return (
                                    <span className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded bg-primary/10 text-primary">
                                      <CalendarDays className="h-3 w-3" />
                                      {formatarData(t.scheduled_at, "d MMM HH:mm")}
                                    </span>
                                  );
                                })()}
                                <span className={`text-xs px-2 py-0.5 rounded ${STATUS_COLORS[item.status]}`}>
                                  {STATUS_LABELS[item.status]}
                                </span>
                                {emAndamento(item.status) && !item.cancelled_at && passouDaDataPrevista(item.planned_date, hojeIso) && (
                                  <span
                                    className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-xs font-medium"
                                    style={{ backgroundColor: `${COR_AVISO}1F`, color: COR_AVISO, border: `1px solid ${COR_AVISO}66` }}
                                    title="Tarefa em andamento que passou da data prevista — segue em andamento, não é atraso"
                                  >
                                    <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
                                    {AVISO_FORA_DO_PRAZO}
                                  </span>
                                )}
                                {assinaturaPendente(item) && (
                                  <span
                                    className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-xs font-semibold"
                                    style={{ backgroundColor: COR_PENDENTE_ASSINATURA, color: "#1C1917" }}
                                    title="Etapa concluída aguardando a assinatura do cliente"
                                  >
                                    <Stamp className="h-3 w-3 shrink-0" aria-hidden="true" />
                                    Aguardando assinatura
                                  </span>
                                )}
                                {assinaturaDispensada(item) && (
                                  <span
                                    className="inline-flex items-center gap-1 rounded bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground"
                                    title="Pendência de assinatura anterior dispensada pela equipe"
                                  >
                                    Assinatura dispensada
                                  </span>
                                )}
                                {open ? <ChevronDown className="h-4 w-4 text-muted-foreground ml-auto" /> : <ChevronRight className="h-4 w-4 text-muted-foreground ml-auto" />}
                              </button>
                            </div>

                            {/* Expanded details */}
                            {open && (
                              <div className="mt-3 sm:ml-8 space-y-3 pb-2">
                                <Input value={item.title} onChange={(e) => updateItem(phase.id, item.id, { title: e.target.value })}
                                  disabled={!canEdit}
                                  placeholder="Título do item" />
                                <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-2">
                                  <div className="space-y-1">
                                    <label className="text-xs uppercase text-muted-foreground">Prevista</label>
                                    <div className="flex items-center gap-1">
                                      <Input type="date" value={item.planned_date || ""} onChange={(e) => updateItem(phase.id, item.id, { planned_date: e.target.value || null })} disabled={!canEdit} />
                                      {canEdit && item.planned_date && (
                                        <Button
                                          variant="ghost"
                                          size="icon"
                                          className="h-9 w-9 shrink-0 text-muted-foreground"
                                          title="Tirar a data prevista"
                                          aria-label="Tirar a data prevista"
                                          onClick={() => updateItem(phase.id, item.id, { planned_date: null })}
                                        >
                                          <X className="h-4 w-4" />
                                        </Button>
                                      )}
                                    </div>
                                  </div>
                                  <div className="space-y-1">
                                    <label className="text-xs uppercase text-muted-foreground">Conclusão</label>
                                    <Input type="date" value={item.done_date || ""} onChange={(e) => updateItem(phase.id, item.id, { done_date: e.target.value || null })} disabled={!canEdit} />
                                  </div>
                                  <div className="space-y-1">
                                    <label className="text-xs uppercase text-muted-foreground">Status</label>
                                    <select
                                      value={pendingOverdueStatus[item.id] ? "overdue" : item.status}
                                      onChange={(e) => changeItemStatus(phase, item, e.target.value)}
                                      disabled={!canEdit}
                                      className="w-full h-10 rounded-md border border-input bg-background px-2 text-sm"
                                    >
                                      {Object.entries(STATUS_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                                    </select>
                                  </div>
                                  <div className="space-y-1">
                                    <label className="text-xs uppercase text-muted-foreground">Responsável</label>
                                    <Input value={item.assignee || ""} onChange={(e) => updateItem(phase.id, item.id, { assignee: e.target.value || null })} disabled={!canEdit} />
                                  </div>
                                </div>
                                <div className="space-y-1.5">
                                  <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Observações</label>
                                  <Textarea
                                    placeholder="Observação interna opcional da tarefa…"
                                    value={item.notes || ""}
                                    rows={2}
                                    disabled={!canEdit}
                                    onChange={(e) => changeItemNotes(phase, item, e.target.value)}
                                  />
                                </div>
                                {(item.status === "overdue" || pendingOverdueStatus[item.id]) && (
                                  <div className="space-y-1.5 rounded-md border border-[#DC2626]/30 bg-[#DC2626]/5 p-3">
                                    <label htmlFor={`delay-reason-${item.id}`} className="inline-flex rounded-full bg-[#DC2626] px-2.5 py-1 text-xs font-semibold text-white">
                                      Motivo do atraso · obrigatório
                                    </label>
                                    <Textarea
                                      id={`delay-reason-${item.id}`}
                                      placeholder="Explique brevemente o motivo do atraso…"
                                      value={item.delay_reason || ""}
                                      rows={2}
                                      disabled={!canEdit}
                                      aria-required="true"
                                      aria-invalid={Boolean(pendingOverdueStatus[item.id] && !item.delay_reason?.trim())}
                                      onChange={(e) => changeItemDelayReason(phase, item, e.target.value)}
                                    />
                                    {pendingOverdueStatus[item.id] && !item.delay_reason?.trim() && (
                                      <p className="inline-flex rounded bg-[#DC2626] px-2 py-1 text-xs font-medium text-white" role="alert">
                                        Informe o motivo para salvar esta tarefa como atrasada.
                                      </p>
                                    )}
                                    {item.status === "overdue" && !item.delay_reason?.trim() && (
                                      <p className="inline-flex rounded bg-[#DC2626] px-2 py-1 text-xs font-medium text-white" role="alert">
                                        Esta tarefa precisa de um motivo de atraso.
                                      </p>
                                    )}
                                  </div>
                                )}

                                {/* Assinatura do cliente */}
                                <div className="rounded-md border border-dashed border-border p-3 space-y-2">
                                  <div className="flex items-center gap-2 text-xs font-medium">
                                    <Stamp className="h-3.5 w-3.5 shrink-0" style={{ color: COR_PENDENTE_ASSINATURA }} aria-hidden="true" />
                                    Assinatura do cliente
                                  </div>
                                  {item.validated_at ? (
                                    <p className="text-xs leading-5 text-foreground">
                                      Validado{item.validated_by ? ` por ${item.validated_by}` : ""} em{" "}
                                      {formatarData(item.validated_at, "dd/MM/yyyy HH:mm", item.validated_at)}.
                                    </p>
                                  ) : (
                                    <p className="text-xs leading-5 text-muted-foreground">
                                      {item.status === "done"
                                        ? assinaturaDispensada(item)
                                          ? "Etapa concluída — pendência de assinatura anterior dispensada. Um novo link ainda pode ser gerado."
                                          : "Etapa concluída — aguardando a assinatura do cliente."
                                        : "Gere um link para o cliente assinar esta etapa (ou marque a etapa como concluída antes)."}
                                    </p>
                                  )}
                                  {canEdit && (
                                    <Button
                                      variant="outline"
                                      size="sm"
                                      type="button"
                                      onClick={() => setLinkTarget({ kind: "item", ids: [item.id], titulo: item.title || "Etapa" })}
                                    >
                                      <Stamp className="h-3.5 w-3.5 shrink-0" /> Gerar / Copiar link de assinatura
                                    </Button>
                                  )}
                                </div>

                                {/* Visita vinculada */}
                                <div className="rounded-md border border-dashed border-border p-3 space-y-2">
                                  <div className="flex items-center gap-2 text-xs font-medium">
                                    <Link2 className="h-3.5 w-3.5 text-primary" />
                                    Visita vinculada
                                  </div>
                                  <div className="flex flex-wrap gap-2 items-center">
                                    <select
                                      value={item.training_id || ""}
                                      onChange={(e) => updateItem(phase.id, item.id, { training_id: e.target.value || null } as any)}
                                      disabled={!canEdit}
                                      className="flex-1 min-w-[200px] h-10 rounded-md border border-input bg-background px-2 text-sm"
                                    >
                                      <option value="">— Nenhuma visita vinculada —</option>
                                      {trainings.map((t) => (
                                        <option key={t.id} value={t.id}>
                                          {formatarData(t.scheduled_at, "d MMM yyyy HH:mm")} · {t.title}{t.client ? ` — ${t.client}` : ""}
                                          {t.status === "concluido" ? " (finalizada)" : t.status === "cancelado" ? " (cancelada)" : ""}
                                        </option>
                                      ))}
                                    </select>
                                    {item.training_id && (
                                      <>
                                        <Link to={`/treinamento/${item.training_id}`}>
                                          <Button variant="outline" size="sm" type="button">
                                            <CalendarDays className="h-3.5 w-3.5" /> Abrir visita
                                          </Button>
                                        </Link>
                                        <Button variant="outline" size="sm" type="button"
                                          onClick={() => updateItem(phase.id, item.id, { training_id: null } as any)} disabled={!canEdit}>
                                          <Unlink className="h-3.5 w-3.5" /> Desvincular
                                        </Button>
                                        {!estaConcluida(item.status) && (
                                          <Button size="sm" type="button"
                                            onClick={() => finalizeLinkedTraining(item)} disabled={!canEdit}>
                                            <Flag className="h-3.5 w-3.5" /> Finalizar visita e etapa
                                          </Button>
                                        )}
                                      </>
                                    )}
                                  </div>
                                  {item.training_id && (
                                    <p className="text-[11px] text-muted-foreground">
                                      Ao marcar a visita como concluída na agenda, esta etapa é finalizada automaticamente.
                                    </p>
                                  )}
                                </div>

                                {canEdit && (
                                  <div className="flex items-center justify-between">
                                    <div className="flex gap-1">
                                      <Button variant="ghost" size="sm" onClick={() => moveItem(phase, ii, -1)} disabled={ii === 0}>
                                        <ArrowUp className="h-3 w-3" />
                                      </Button>
                                      <Button variant="ghost" size="sm" onClick={() => moveItem(phase, ii, 1)} disabled={ii === phase.items.length - 1}>
                                        <ArrowDown className="h-3 w-3" />
                                      </Button>
                                    </div>
                                    <div className="flex gap-1">
                                      <Button variant="ghost" size="sm" onClick={() => duplicateItem(phase, item)}>
                                        <Copy className="h-3 w-3" /> Duplicar
                                      </Button>
                                      <Button variant="ghost" size="sm" onClick={() => void confirmarRemocaoDaEtapa(phase.id, item.id)} className="text-destructive">
                                        <Trash2 className="h-3 w-3" /> Remover
                                      </Button>
                                    </div>
                                  </div>
                                )}
                              </div>
                            )}
                          </li>
                        );
                      })}
                    </ul>

                    {canEdit && (
                      <Button variant="outline" size="sm" onClick={() => addItem(phase)} className="w-full">
                        <Plus className="h-4 w-4" /> Adicionar item
                      </Button>
                    )}

                    <p className="text-[11px] text-muted-foreground flex items-center gap-1 pt-2 border-t border-border">
                      <Save className="h-3 w-3" /> Salvamento automático ativo.
                    </p>
                  </CardContent>
                </Card>
              );
            })()}
          </section>
        </div>
        </>)}
        {tab === "modulos" && !livre && (
          <ModulesPanel
            modules={modules}
            phases={phases}
            canEdit={canEdit}
            scheduleDelayReason={schedule?.delay_reason || null}
            clientObservation={schedule?.client_observation || null}
            onUpdateSchedule={updateSchedule}
            onAdd={addModule}
            onUpdate={updateModule}
            onRemove={removeModule}
            onTogglePhase={togglePhaseInModule}
            progressOf={moduleProgress}
            onSignatureLink={(m) => setLinkTarget({ kind: "module", ids: [m.id], titulo: m.title || "Módulo" })}
          />
        )}
      </main>

      {schedule && (
        <SignatureLinkDialog
          open={Boolean(linkTarget)}
          onOpenChange={(o) => !o && setLinkTarget(null)}
          scheduleId={schedule.id}
          clientName={schedule.client_name}
          target={linkTarget}
          copiarAoGerar
        />
      )}

      <Dialog open={dispensarAberto} onOpenChange={(o) => !dispensando && setDispensarAberto(o)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Dispensar pendências anteriores de assinatura</DialogTitle>
            <DialogDescription>
              Isso limpa apenas as pendências de assinatura que já existem neste momento. O fluxo de assinatura
              continua valendo: etapas concluídas ou módulos finalizados depois de agora continuam gerando
              pendência até o cliente assinar.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-1 text-sm">
            <div
              className="rounded-lg border px-3 py-2.5 text-xs leading-5"
              style={{
                borderColor: `${COR_PENDENTE_ASSINATURA}66`,
                backgroundColor: `${COR_PENDENTE_ASSINATURA}14`,
              }}
            >
              <p className="font-semibold text-foreground">
                {pendenciasDeAssinatura.total === 0
                  ? "Nenhuma pendência de assinatura encontrada neste momento."
                  : `${pendenciasDeAssinatura.total} pendência(s) serão dispensadas:`}
              </p>
              {pendenciasDeAssinatura.total > 0 && (
                <p className="mt-1 text-muted-foreground">
                  {pendenciasDeAssinatura.itens.length} etapa(s) concluída(s) aguardando assinatura
                  {pendenciasDeAssinatura.modulos.length > 0
                    ? ` · ${pendenciasDeAssinatura.modulos.length} módulo(s) finalizado(s) aguardando assinatura`
                    : ""}
                  .
                </p>
              )}
            </div>
            <p className="text-xs leading-5 text-muted-foreground">
              As pendências dispensadas somem do alerta e deixam de bloquear o relatório público, mas
              <strong className="text-foreground"> não</strong> viram assinatura do cliente e
              <strong className="text-foreground"> não</strong> desativam a assinatura para o futuro.
              Se quiser, ainda é possível gerar um link de assinatura para essas etapas.
            </p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDispensarAberto(false)} disabled={dispensando}>
              Cancelar
            </Button>
            <Button
              onClick={() => void dispensarPendenciasDeAssinatura()}
              disabled={dispensando || pendenciasDeAssinatura.total === 0}
            >
              {dispensando ? "Dispensando…" : "Dispensar pendências anteriores"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(reprogramarDialogo)}
        onOpenChange={(o) => !reprogramando && !o && setReprogramarDialogo(null)}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Alterar a data prevista desta etapa</DialogTitle>
            <DialogDescription>
              A data de “{reprogramarDialogo?.titulo}” mudou
              {reprogramarDialogo?.de ? ` de ${formatarData(reprogramarDialogo.de, "dd/MM/yyyy")}` : ""} para{" "}
              <strong className="text-foreground">
                {reprogramarDialogo?.para ? formatarData(reprogramarDialogo.para, "dd/MM/yyyy") : ""}
              </strong>
              . Deseja reprogramar também as etapas seguintes?
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-1 text-sm">
            <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-border px-3 py-2.5">
              <input
                type="checkbox"
                className="mt-0.5 h-4 w-4 accent-primary"
                checked={reprogramarMarcado}
                onChange={(e) => setReprogramarMarcado(e.target.checked)}
                disabled={reprogramando}
              />
              <span>
                <span className="block font-medium text-foreground">Reprogramar as etapas seguintes</span>
                <span className="block text-xs leading-5 text-muted-foreground">
                  As etapas posteriores são deslocadas pelo mesmo número de dias (sem cair em fim de semana).
                  Deixe <strong className="text-foreground">desmarcado</strong> para mudar só esta etapa — as
                  demais ficam exatamente como estão.
                </span>
              </span>
            </label>
            {reprogramarMarcado && reprogramarDialogo && (() => {
              const previa = remapearDatasPosteriores(
                listaParaCascata(reprogramarDialogo.itemId, reprogramarDialogo.de),
                reprogramarDialogo.itemId,
                reprogramarDialogo.para,
              );
              return (
                <div className="rounded-lg border border-border px-3 py-2.5 text-xs leading-5 text-muted-foreground">
                  {previa.length === 0
                    ? "Nenhuma etapa seguinte precisa ser reprogramada (mudança para data mais cedo ou sem etapas depois)."
                    : `${previa.length} etapa(s) seguinte(s) serão deslocadas.`}
                </div>
              );
            })()}
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setReprogramarDialogo(null)}
              disabled={reprogramando}
            >
              Manter só esta etapa
            </Button>
            <Button
              onClick={() => void confirmarReprogramacao()}
              disabled={reprogramando || !reprogramarMarcado}
            >
              {reprogramando ? "Aplicando…" : "Reprogramar etapas seguintes"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ColarListaDialog
        open={colarAberto}
        onOpenChange={setColarAberto}
        fases={phases}
        fasePadrao={phases.find((p) => p.id === activePhaseId)?.title || ""}
        onConfirm={colarAtividades}
      />

      {(() => {
        const fase = phases.find((p) => p.id === remarcarFaseId);
        if (!fase) return null;
        return (
          <PhaseDateShiftDialog
            open
            onOpenChange={(o) => !o && setRemarcarFaseId(null)}
            fase={fase.title || `Fase ${phases.indexOf(fase) + 1}`}
            items={fase.items}
            onApplied={load}
          />
        );
      })()}
    </div>
  );
}

/* ---------------------------------------------------------------------------
   "Colar lista" — preenche o cronograma à mão, em lote:
   uma atividade por linha, com responsável e data opcionais,
   separados por "|" ou ";"  →  "Conferir medidas | João | 14/10".
--------------------------------------------------------------------------- */
function ColarListaDialog({
  open,
  onOpenChange,
  fases,
  fasePadrao,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  fases: Phase[];
  fasePadrao: string;
  onConfirm: (
    destino: { faseId?: string; tituloFase: string },
    linhas: { title: string; planned_date: string | null; assignee: string | null }[],
  ) => Promise<void> | void;
}) {
  const [fase, setFase] = useState(fasePadrao);
  const [texto, setTexto] = useState("");
  const [gravando, setGravando] = useState(false);
  const { itens, ignoradas } = useMemo(() => lerLinhasDeItens(texto), [texto]);

  useEffect(() => {
    if (open) {
      setFase(fasePadrao);
      setTexto("");
    }
  }, [open, fasePadrao]);

  const confirmar = async () => {
    if (!itens.length) return;
    setGravando(true);
    try {
      const existente = fases.find((f) => f.title.trim().toLowerCase() === fase.trim().toLowerCase());
      await onConfirm({ faseId: existente?.id, tituloFase: fase }, itens);
      onOpenChange(false);
    } finally {
      setGravando(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>Colar lista de atividades</DialogTitle>
          <DialogDescription>
            Uma atividade por linha. Opcionalmente: <code className="text-xs">Atividade | responsável | 12/10</code>.
            Datas em 12/10, 12/10/2026 ou 2026-10-12.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="space-y-1.5">
            <label className="text-xs uppercase tracking-wider text-muted-foreground">Fase</label>
            <Input
              list="fases-do-cronograma"
              value={fase}
              onChange={(e) => setFase(e.target.value)}
              placeholder="Ex.: Execução (se não existir, a fase é criada)"
            />
            <datalist id="fases-do-cronograma">
              {fases.map((f) => (
                <option key={f.id} value={f.title} />
              ))}
            </datalist>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs uppercase tracking-wider text-muted-foreground">Atividades</label>
            <Textarea
              rows={8}
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              placeholder={"Conferir medidas | João | 14/10\\nComprar material\\nIniciar execução | 21/10"}
              className="font-mono text-xs"
            />
          </div>
          <p className="text-xs text-muted-foreground">
            {itens.length === 0
              ? "Nada reconhecido ainda."
              : `${itens.length} atividade(s) reconhecida(s)${ignoradas ? ` · ${ignoradas} linha(s) ignorada(s)` : ""}.`}
          </p>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button onClick={() => void confirmar()} disabled={!itens.length || gravando}>
            {gravando ? "Adicionando…" : `Adicionar ${itens.length} atividade(s)`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
/* ---------------------------------------------------------------------------
   Painel de Módulos: agrupam fases para acompanhar avanço e finalização de
   cada pedaço da implantação. Cada módulo tem datas previstas/realizadas e um
   motivo de atraso que vai para o relatório quando ele está atrasado.
--------------------------------------------------------------------------- */
function ModulesPanel({
  modules,
  phases,
  canEdit,
  scheduleDelayReason,
  clientObservation,
  onUpdateSchedule,
  onAdd,
  onUpdate,
  onRemove,
  onTogglePhase,
  progressOf,
  onSignatureLink,
}: {
  modules: Module[];
  phases: Phase[];
  canEdit: boolean;
  scheduleDelayReason: string | null;
  clientObservation: string | null;
  onUpdateSchedule: (patch: Partial<Schedule>) => void;
  onAdd: () => void;
  onUpdate: (id: string, patch: Partial<Module>) => void;
  onRemove: (id: string) => void;
  onTogglePhase: (moduleId: string, phaseId: string) => void;
  progressOf: (m: Module) => { done: number; total: number; pct: number };
  onSignatureLink: (m: Module) => void;
}) {
  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="space-y-2 p-4">
          <div>
            <label htmlFor="client-observation" className="text-sm font-semibold text-foreground">Observação geral da implantação</label>
            <p className="mt-1 text-xs leading-5 text-muted-foreground">
              Esta mensagem aparece para o cliente no link de acompanhamento. Campo opcional.
            </p>
          </div>
          <Textarea
            id="client-observation"
            rows={3}
            value={clientObservation || ""}
            onChange={(e) => onUpdateSchedule({ client_observation: e.target.value || null })}
            disabled={!canEdit}
            placeholder="Ex.: Implantação correndo bem; estamos na reta final do estoque."
          />
        </CardContent>
      </Card>

      <Card className="border-amber-500/30 bg-amber-500/5">
        <CardContent className="p-4 space-y-1.5">
          <label className="text-xs font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-300">Motivo interno de atraso geral</label>
          <Textarea
            rows={2}
            value={scheduleDelayReason || ""}
            onChange={(e) => onUpdateSchedule({ delay_reason: e.target.value || null })}
            disabled={!canEdit}
            placeholder="Anotação interna para a equipe sobre o atraso geral."
          />
        </CardContent>
      </Card>

      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold">Módulos do cronograma</h2>
          <p className="text-xs text-muted-foreground">
            Agrupam fases para acompanhar o avanço e a finalização de cada etapa da implantação.
          </p>
        </div>
        {canEdit && (
          <Button onClick={onAdd} size="sm" variant="outline">
            <Plus className="h-4 w-4 mr-1" /> Módulo
          </Button>
        )}
      </div>

      {modules.length === 0 && (
        <p className="text-sm text-muted-foreground rounded-lg border border-dashed border-border p-6 text-center">
          Nenhum módulo ainda. Clique em “Módulo” para criar (ex.: Estoque e comercial, Faturamento, Financeiro…).
        </p>
      )}

      <div className="grid gap-4">
        {modules.map((m) => {
          const prog = progressOf(m);
          const atrasado =
            !!m.planned_end_date && !m.actual_end_date && new Date(m.planned_end_date + "T23:59:59") < new Date();
          return (
            <Card key={m.id}>
              <CardContent className="p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <Input
                    value={m.title}
                    onChange={(e) => onUpdate(m.id, { title: e.target.value })}
                    disabled={!canEdit}
                    className="font-semibold"
                  />
                  {canEdit && (
                    <div className="flex shrink-0 items-center gap-1">
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-9 shrink-0"
                        onClick={() => onSignatureLink(m)}
                        title="Gerar um link para o cliente assinar a finalização deste módulo"
                      >
                        <Stamp className="h-4 w-4 shrink-0" />
                        <span className="hidden sm:inline ml-1.5">Gerar / Copiar link do módulo</span>
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="text-destructive shrink-0"
                        onClick={() => onRemove(m.id)}
                        aria-label="Remover módulo"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  )}
                </div>

                {m.validated_at ? (
                  <span
                    className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-semibold leading-4 text-white"
                    style={{ backgroundColor: "#16A34A" }}
                  >
                    <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    Validado{m.validated_by ? ` por ${m.validated_by}` : ""}
                    {m.validated_at ? ` · ${new Date(m.validated_at).toLocaleDateString("pt-BR")}` : ""}
                  </span>
                ) : m.signature_dismissed_at ? (
                  <p className="text-xs text-muted-foreground">
                    Pendência de assinatura anterior dispensada — um novo link ainda pode ser gerado.
                  </p>
                ) : (
                  <p className="text-xs text-muted-foreground">Aguardando a assinatura do cliente.</p>
                )}

                <div className="grid sm:grid-cols-3 gap-2">
                  <div className="space-y-1">
                    <label className="text-xs uppercase text-muted-foreground">Início previsto</label>
                    <Input
                      type="date"
                      value={m.planned_start_date || ""}
                      onChange={(e) => onUpdate(m.id, { planned_start_date: e.target.value || null })}
                      disabled={!canEdit}
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs uppercase text-muted-foreground">Finalização prevista</label>
                    <Input
                      type="date"
                      value={m.planned_end_date || ""}
                      onChange={(e) => onUpdate(m.id, { planned_end_date: e.target.value || null })}
                      disabled={!canEdit}
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs uppercase text-muted-foreground">Finalização real</label>
                    <Input
                      type="date"
                      value={m.actual_end_date || ""}
                      onChange={(e) => onUpdate(m.id, { actual_end_date: e.target.value || null })}
                      disabled={!canEdit}
                    />
                  </div>
                </div>

                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-muted-foreground">Avanço</span>
                    <span className="font-medium">{prog.pct}% · {prog.done}/{prog.total}</span>
                  </div>
                  <div className="h-2 rounded-full bg-muted overflow-hidden">
                    <div
                      className={`h-full ${prog.pct === 100 ? "bg-emerald-500" : atrasado ? "bg-red-500" : "bg-primary"}`}
                      style={{ width: `${Math.max(prog.pct, 2)}%` }}
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs uppercase text-muted-foreground">Fases deste módulo</label>
                  <div className="flex flex-wrap gap-1.5">
                    {m.phase_ids.map((pid) => {
                      const f = phases.find((p) => p.id === pid);
                      if (!f) return null;
                      return (
                        <span key={pid} className="inline-flex items-center gap-1 rounded-full bg-primary/10 text-primary text-xs px-2 py-0.5">
                          {f.title}
                          {canEdit && (
                            <button
                              onClick={() => onTogglePhase(m.id, pid)}
                              className="ml-0.5 hover:text-destructive"
                              aria-label="Remover fase do módulo"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          )}
                        </span>
                      );
                    })}
                    {canEdit && (
                      <select
                        value=""
                        onChange={(e) => { if (e.target.value) onTogglePhase(m.id, e.target.value); }}
                        className="h-7 rounded-full border border-dashed border-input bg-background px-2 text-xs"
                      >
                        <option value="">+ fase</option>
                        {phases.map((p) => (
                          <option key={p.id} value={p.id} disabled={m.phase_ids.includes(p.id)}>{p.title}</option>
                        ))}
                      </select>
                    )}
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-xs uppercase text-muted-foreground">Motivo de atraso</label>
                  <Textarea
                    rows={2}
                    value={m.delay_reason || ""}
                    onChange={(e) => onUpdate(m.id, { delay_reason: e.target.value || null })}
                    disabled={!canEdit}
                    placeholder="Se este módulo estiver atrasado, explique o motivo para o relatório."
                  />
                </div>
                {atrasado && m.delay_reason && (
                  <p className="text-xs text-red-600 dark:text-red-400">⚠ Módulo em atraso: {m.delay_reason}</p>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
