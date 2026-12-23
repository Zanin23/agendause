import { useCallback, useEffect, useMemo, useState, type Dispatch, type SetStateAction } from "react";
import { confirmDialog } from "@/components/ConfirmDialog";
import { useNavigate } from "react-router-dom";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import {
  RefreshCw, Printer, Download, Filter, X, Save, FolderOpen, Copy, Trash2, Loader2,
  Building2, ListChecks, CalendarRange, GraduationCap, Code2, AlertCircle, Users, FileText,
  ChevronRight, LayoutDashboard, Layers, CheckCircle2, type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Card, CardContent } from "@/components/ui/card";
import Clients from "@/pages/Clients";
import { dataSegura, formatarData } from "@/lib/schedule";

/* ---------- types ---------- */
type Schedule = { id: string; client_name: string; start_date: string; status: string; use_team: string[] | null; modality: string; delay_reason: string | null };
type Phase = { id: string; schedule_id: string; title: string };
type Item = { id: string; phase_id: string; title: string; status: string; assignee: string | null; planned_date: string | null; done_date: string | null; training_id: string | null; notes: string | null };
type Training = { id: string; title: string; client: string | null; scheduled_at: string; status: string; visit_type: string; requires_acceptance: boolean; duration_minutes: number; created_by: string };
type Billing = { id: string; number: string; client: string; title: string; status: string; created_at: string; week_start: string; delivered_at: string | null };
type Accept = { training_id: string; accepted_at: string };
type Module = {
  id: string; schedule_id: string; position: number; title: string; description: string | null;
  planned_start_date: string | null; planned_end_date: string | null; actual_end_date: string | null;
  delay_reason: string | null;
};
type ModulePhase = { module_id: string; phase_id: string; position: number };

type Activity = Item & {
  client: string; scheduleId: string; module: string; state: "done" | "late" | "progress" | "pending" | "cancelled";
  delay: number;
  /** Em andamento que passou da data prevista: aviso âmbar, não atraso. */
  lateWarning?: boolean;
};

type Filters = {
  client: string; project: string; responsible: string; module: string; projectStatus: string;
  activityStatus: string; from: string; to: string; visitType: string; trainingStatus: string; devStatus: string;
};
const EMPTY: Filters = { client: "", project: "", responsible: "", module: "", projectStatus: "", activityStatus: "", from: "", to: "", visitType: "", trainingStatus: "", devStatus: "" };

type Tab = "geral" | "implantacoes" | "cronograma" | "atividades" | "treinamentos" | "desenvolvimento" | "pendencias" | "responsaveis" | "executivo" | "modulos";
const TABS: { id: Tab; label: string }[] = [
  { id: "geral", label: "Visão Geral" }, { id: "implantacoes", label: "Implantações" }, { id: "cronograma", label: "Cronograma" },
  { id: "atividades", label: "Atividades" }, { id: "treinamentos", label: "Treinamentos" }, { id: "desenvolvimento", label: "Desenvolvimento" },
  { id: "pendencias", label: "Pendências" }, { id: "responsaveis", label: "Responsáveis" }, { id: "executivo", label: "Executivo" },
  { id: "modulos", label: "Módulos" },
];

// Navegação lateral do relatório (padrão de app: hierarquia rasa, 1 clique por seção)
const SECTIONS: { key: Tab; label: string; icon: LucideIcon; desc: string }[] = [
  { key: "geral", label: "Visão Geral", icon: LayoutDashboard, desc: "Resumo do portfólio e relatórios por empresa" },
  { key: "implantacoes", label: "Implantações", icon: Building2, desc: "Andamento de cada implantação e seus módulos" },
  { key: "cronograma", label: "Cronograma", icon: CalendarRange, desc: "Linha do tempo e cumprimento de prazos" },
  { key: "atividades", label: "Atividades", icon: ListChecks, desc: "Ciclo de vida e atividades atrasadas" },
  { key: "treinamentos", label: "Treinamentos", icon: GraduationCap, desc: "Adoção e assinaturas de treinamento" },
  { key: "desenvolvimento", label: "Desenvolvimento", icon: Code2, desc: "Solicitações a cobrar e prazos" },
  { key: "pendencias", label: "Pendências", icon: AlertCircle, desc: "Itens pendentes por responsável" },
  { key: "responsaveis", label: "Responsáveis", icon: Users, desc: "Capacitação e desempenho por pessoa" },
  { key: "executivo", label: "Executivo", icon: FileText, desc: "Visão consolidada para diretoria" },
  { key: "modulos", label: "Módulos", icon: Layers, desc: "Progresso por módulo e etapa" },
];

type PriorityItem = { id: string; kind: string; label: string; sub?: string; tone: "bad" | "warn"; onClick: () => void };

type Saved = { id: string; name: string; tab: Tab; filters: Filters; createdAt: string };
const SAVED_KEY = "treinacheck.savedReports";

/* ---------- helpers ---------- */
const today0 = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
const pd = (s: string | null) => dataSegura(s);
const diffDays = (a: Date, b: Date) => Math.round((a.getTime() - b.getTime()) / 86400000);
const fmt = (s: string | null) => (s ? formatarData(s, "dd/MM/yyyy", "—") : "—");
const fmtDT = (s: string) => formatarData(s, "dd/MM/yyyy HH:mm", "—");
const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);

const STATE_LABEL: Record<Activity["state"], string> = { done: "Concluída", late: "Atrasada", progress: "Em andamento", pending: "Pendente", cancelled: "Cancelada" };
const STATE_CLS: Record<Activity["state"], string> = {
  // azul = Em andamento / Concluído; âmbar = aviso; vermelho = Atrasada
  done: "bg-[#2563EB]/10 text-[#2563EB] border-[#2563EB]/30",
  late: "bg-destructive/10 text-destructive border-destructive/30",
  progress: "bg-[#2563EB]/10 text-[#2563EB] border-[#2563EB]/30",
  pending: "bg-muted text-muted-foreground border-border",
  cancelled: "bg-muted text-muted-foreground border-border line-through",
};
type ProjHealth = "ok" | "warn" | "late" | "idle" | "done" | "paused";
const PH_LABEL: Record<ProjHealth, string> = { ok: "Dentro do prazo", warn: "Atenção", late: "Em atraso", idle: "Não iniciada", done: "Concluída", paused: "Pausada / aguardando cliente" };
const PH_BAR: Record<ProjHealth, string> = { ok: "bg-emerald-500", warn: "bg-amber-500", late: "bg-destructive", idle: "bg-slate-400", done: "bg-sky-500", paused: "bg-slate-400" };
const PH_CLS: Record<ProjHealth, string> = {
  ok: "bg-emerald-500/10 text-emerald-800 dark:text-emerald-400 border-emerald-500/30",
  warn: "bg-amber-500/10 text-amber-800 dark:text-amber-400 border-amber-500/30",
  late: "bg-destructive/10 text-destructive border-destructive/30",
  idle: "bg-muted text-muted-foreground border-border",
  done: "bg-sky-500/10 text-sky-800 dark:text-sky-400 border-sky-500/30",
  paused: "bg-muted text-muted-foreground border-border",
};
const TR_LABEL: Record<string, string> = { agendado: "Agendado", concluido: "Realizado", cancelado: "Cancelado", reagendado: "Reagendado" };
const DEV_LABEL: Record<string, string> = { pending: "Aberta", delivered: "Concluída", rescheduled: "Reprogramada", cancelled: "Cancelada" };
const VT_LABEL: Record<string, string> = { presencial: "Presencial", interno: "Ajuste interno", remoto: "Remoto" };

function downloadCSV(name: string, header: string[], rows: (string | number)[][]) {
  const esc = (v: string | number) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const csv = "\uFEFF" + [header, ...rows].map((r) => r.map(esc).join(";")).join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  a.download = `${name}-${format(new Date(), "yyyy-MM-dd")}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

/* ---------- main ---------- */
export default function ManagementReports({ initialClient }: { initialClient?: string }) {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [phases, setPhases] = useState<Phase[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [trainings, setTrainings] = useState<Training[]>([]);
  const [billing, setBilling] = useState<Billing[]>([]);
  const [accepts, setAccepts] = useState<Accept[]>([]);
  const [modules, setModules] = useState<Module[]>([]);
  const [modulePhases, setModulePhases] = useState<ModulePhase[]>([]);
  const [draft, setDraft] = useState<Filters>(EMPTY);
  const [f, setF] = useState<Filters>(EMPTY);
  const [tab, setTab] = useState<Tab>("geral");
  const [showFilters, setShowFilters] = useState(false);
  const [lateBucket, setLateBucket] = useState<"all" | "0" | "1-7" | "8-15" | "16-30" | "30+">("all");
  const [onlyOverdue, setOnlyOverdue] = useState(false);
  const [chronoView, setChronoView] = useState<"grafico" | "tabela" | "projeto">("grafico");
  const [saved, setSaved] = useState<Saved[]>(() => { try { return JSON.parse(localStorage.getItem(SAVED_KEY) || "[]"); } catch { return []; } });
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const [s, p, i, t, b, a, m, mp] = await Promise.all([
      supabase.from("implementation_schedules").select("id,client_name,start_date,status,use_team,modality,delay_reason"),
      supabase.from("schedule_phases").select("id,schedule_id,title"),
      supabase.from("schedule_items").select("id,phase_id,title,status,assignee,planned_date,done_date,training_id,notes").limit(10000),
      supabase.from("trainings").select("id,title,client,scheduled_at,status,visit_type,requires_acceptance,duration_minutes,created_by").limit(5000),
      supabase.from("billing_requests").select("id,number,client,title,status,created_at,week_start,delivered_at").limit(5000),
      supabase.from("training_acceptances").select("training_id,accepted_at").limit(10000),
      supabase.from("schedule_modules").select("id,schedule_id,position,title,description,planned_start_date,planned_end_date,actual_end_date,delay_reason").limit(10000),
      supabase.from("schedule_module_phases").select("module_id,phase_id,position").limit(20000),
    ]);
    if (s.error || i.error || t.error) toast.error("Não foi possível carregar alguns dados.");
    setSchedules((s.data as Schedule[]) || []);
    setPhases((p.data as Phase[]) || []);
    setItems((i.data as Item[]) || []);
    setTrainings((t.data as Training[]) || []);
    setBilling((b.data as Billing[]) || []);
    setAccepts((a.data as Accept[]) || []);
    setModules((m.data as Module[]) || []);
    setModulePhases((mp.data as ModulePhase[]) || []);
    setUpdatedAt(new Date());
    setLoading(false);
  }, []);
  useEffect(() => { load(); }, [load]);
  // deep-link: quando chega de um cronograma (/?tab=clientes&client=NOME), foca na empresa
  useEffect(() => { if (initialClient) setF((cur) => ({ ...cur, client: initialClient })); }, [initialClient]);

  /* ---- derived base data ---- */
  const today = today0();
  const phaseMap = useMemo(() => new Map(phases.map((p) => [p.id, p])), [phases]);
  const schedMap = useMemo(() => new Map(schedules.map((s) => [s.id, s])), [schedules]);

  const activities: Activity[] = useMemo(() => items.flatMap((it) => {
    const ph = phaseMap.get(it.phase_id); if (!ph) return [];
    const sc = schedMap.get(ph.schedule_id); if (!sc) return [];
    const planned = pd(it.planned_date);
    let state: Activity["state"];
    const pausado = ["paused", "waiting_client"].includes(sc.status);
    const vencida = Boolean(planned && planned < today && !pausado);
    // "Em andamento" tem prioridade sobre "Atrasada": só ganha o aviso de prazo.
    if (it.status === "done" || it.status === "validated") state = "done";
    else if (it.status === "not_applicable") state = "cancelled";
    else if (it.status === "in_progress") state = "progress";
    else if (vencida) state = "late";
    else state = "pending";
    const lateWarning = it.status === "in_progress" && vencida;
    const end = it.status === "done" || it.status === "validated" ? pd(it.done_date) ?? today : today;
    const delay = planned && state !== "cancelled" && (state === "done" || !pausado) ? Math.max(0, diffDays(end, planned)) : 0;
    return [{ ...it, client: sc.client_name, scheduleId: sc.id, module: ph.title, state, delay, lateWarning }];
  }), [items, phaseMap, schedMap]); // eslint-disable-line react-hooks/exhaustive-deps

  const acceptSet = useMemo(() => {
    const m = new Map<string, string>(); accepts.forEach((a) => { if (!m.has(a.training_id)) m.set(a.training_id, a.accepted_at); }); return m;
  }, [accepts]);

  const projHealth = useCallback((scId: string): { h: ProjHealth; progress: number; total: number; done: number; late: number } => {
    const acts = activities.filter((a) => a.scheduleId === scId && a.state !== "cancelled");
    const done = acts.filter((a) => a.state === "done").length;
    const late = acts.filter((a) => a.state === "late").length;
    const progress = pct(done, acts.length);
    let h: ProjHealth;
    const st = schedMap.get(scId)?.status;
    if (acts.length && done === acts.length) h = "done";
    else if (st === "paused" || st === "waiting_client") h = "paused";
    else if (done === 0 && !acts.some((a) => a.state === "progress")) h = late ? "late" : "idle";
    else if (late >= 3 || acts.some((a) => a.delay > 15)) h = "late";
    else if (late > 0) h = "warn";
    else h = "ok";
    return { h, progress, total: acts.length, done, late };
  }, [activities, schedMap]);

  /* ---- filter option lists ---- */
  const opts = useMemo(() => ({
    clients: [...new Set([...schedules.map((s) => s.client_name), ...trainings.map((t) => t.client || "").filter(Boolean)])].sort(),
    responsibles: [...new Set([...items.map((i) => i.assignee || "").filter(Boolean), ...schedules.flatMap((s) => s.use_team || [])])].sort(),
    modules: [...new Set(phases.map((p) => p.title))].sort(),
  }), [schedules, trainings, items, phases]);

  /* ---- filtered data ---- */
  const inPeriod = useCallback((d: string | null) => {
    if (!f.from && !f.to) return true; if (!d) return false;
    const x = d.slice(0, 10); return (!f.from || x >= f.from) && (!f.to || x <= f.to);
  }, [f.from, f.to]);
  const clientMatch = useCallback((c: string | null) => !f.client || norm(c || "") === norm(f.client), [f.client]);

  const fSchedules = useMemo(() => schedules.filter((s) =>
    clientMatch(s.client_name) && (!f.project || s.id === f.project) &&
    (!f.projectStatus || projHealth(s.id).h === f.projectStatus) &&
    (!f.responsible || (s.use_team || []).includes(f.responsible) || activities.some((a) => a.scheduleId === s.id && a.assignee === f.responsible))
  ), [schedules, f, clientMatch, projHealth, activities]);
  const fSchedIds = useMemo(() => new Set(fSchedules.map((s) => s.id)), [fSchedules]);

  const fActs = useMemo(() => activities.filter((a) =>
    fSchedIds.has(a.scheduleId) && (!f.module || a.module === f.module) && (!f.responsible || a.assignee === f.responsible) &&
    (!f.activityStatus || a.state === f.activityStatus) && inPeriod(a.planned_date)
  ), [activities, fSchedIds, f, inPeriod]);

  const fTrainings = useMemo(() => trainings.filter((t) =>
    clientMatch(t.client) && (!f.project || norm(t.client || "") === norm(schedMap.get(f.project)?.client_name || "")) &&
    (!f.visitType || t.visit_type === f.visitType) && (!f.trainingStatus || t.status === f.trainingStatus) && inPeriod(t.scheduled_at)
  ), [trainings, f, clientMatch, inPeriod, schedMap]);

  const devDue = (b: Billing): Date | null => {
    const d = pd(b.week_start);
    if (!d) return null;
    d.setDate(d.getDate() + 6);
    return d;
  };
  const fmtDue = (b: Billing) => {
    const d = devDue(b);
    return d ? format(d, "dd/MM/yyyy") : "—";
  };
  const fBilling = useMemo(() => billing.filter((b) =>
    clientMatch(b.client) && (!f.project || norm(b.client) === norm(schedMap.get(f.project)?.client_name || "")) &&
    (!f.devStatus || b.status === f.devStatus) && inPeriod(b.created_at)
  ), [billing, f, clientMatch, inPeriod, schedMap]);

  const valid = fActs.filter((a) => a.state !== "cancelled");
  const lateActs = valid.filter((a) => a.state === "late").sort((a, b) => b.delay - a.delay);
  const pendencias = valid.filter((a) => a.state !== "done");
  const projStats = fSchedules.map((s) => ({ s, ...projHealth(s.id) }));
  // agrupa por empresa (client_name) para a Visão Geral
  const byClient = useMemo(() => {
    const map = new Map<string, typeof projStats>();
    projStats.forEach((p) => {
      const k = p.s.client_name;
      if (!map.has(k)) map.set(k, []);
      map.get(k)!.push(p);
    });
    const order: Record<ProjHealth, number> = { done: 0, idle: 1, ok: 2, warn: 3, late: 4, paused: 1 };
    return Array.from(map.entries())
      .map(([name, stats]) => {
        const total = stats.reduce((s, p) => s + p.total, 0);
        const done = stats.reduce((s, p) => s + p.done, 0);
        const late = stats.reduce((s, p) => s + p.late, 0);
        const avg = total ? Math.round((done / total) * 100) : 0;
        const health = stats.reduce<ProjHealth>((w, p) => (order[p.h] > order[w] ? p.h : w), stats[0].h);
        return { name, stats, total, done, late, avg, health };
      })
      .sort((a, b) => b.late - a.late || order[b.health] - order[a.health] || a.avg - b.avg || a.name.localeCompare(b.name));
  }, [projStats]);

  /* ---- module progress (per cronograma, respeitando filtros) ---- */
  const itemsByPhase = useMemo(() => {
    const m = new Map<string, Item[]>();
    items.forEach((it) => { const a = m.get(it.phase_id) || []; a.push(it); m.set(it.phase_id, a); });
    return m;
  }, [items]);
  const moduleRows = useMemo(() => {
    const phaseSched = new Map(phases.map((p) => [p.id, p.schedule_id]));
    const threads = new Map<string, { moduleId: string; phaseId: string }[]>();
    modulePhases.forEach((mp) => {
      const arr = threads.get(mp.module_id) || []; arr.push({ moduleId: mp.module_id, phaseId: mp.phase_id }); threads.set(mp.module_id, arr);
    });
    return modules
      .filter((m) => fSchedIds.has(m.schedule_id))
      .map((m) => {
        const links = threads.get(m.id) || [];
        const acts = links.flatMap((l) => itemsByPhase.get(l.phaseId) || []).filter((it) => phaseSched.get(it.phase_id) === m.schedule_id);
        const valid = acts.filter((it) => it.status !== "not_applicable");
        const done = valid.filter((it) => it.status === "done" || it.status === "validated").length;
        // Etapa sem data prevista ("A definir data") não coloca o módulo em atraso:
        // só conta se houver etapa aberta com data prevista preenchida.
        const temEtapaAbertaComData = valid.some((it) =>
          it.planned_date && it.status !== "done" && it.status !== "validated" && it.status !== "in_progress");
        const atrasado = !!m.planned_end_date && !m.actual_end_date && temEtapaAbertaComData && new Date(m.planned_end_date + "T23:59:59") < today;
        return { m, sc: schedMap.get(m.schedule_id)!, threads: links, total: valid.length, done, pct: pct(done, valid.length), atrasado, delay: m.delay_reason, schedDelay: schedMap.get(m.schedule_id)?.delay_reason || null };
      })
      .sort((a, b) => (a.sc.client_name + a.m.title).localeCompare(b.sc.client_name + b.m.title));
  }, [modules, modulePhases, itemsByPhase, fSchedIds, phases, schedMap, today]);
  const fModules = moduleRows.filter((r) => !f.project || r.m.schedule_id === f.project);
  const trDone = fTrainings.filter((t) => t.status === "concluido");
  const trNoSign = trDone.filter((t) => t.requires_acceptance && !acceptSet.has(t.id));
  const devOpen = fBilling.filter((b) => b.status === "pending");
  const devLate = devOpen.filter((b) => { const d = devDue(b); return !!d && d < today; });

  // "Próximas ações": consolida o que exige atenção agora (padrão de to-do prioritário)
  const priorityItems = useMemo(() => {
    const items: PriorityItem[] = [];
    lateActs.slice(0, 6).forEach((a) =>
      items.push({ id: `a-${a.id}`, kind: "Atividade atrasada", label: `${a.title}${a.client ? ` · ${a.client}` : ""}`, sub: `${a.delay} dias`, tone: "bad", onClick: () => setTab("atividades") }));
    trNoSign.slice(0, 4).forEach((t) =>
      items.push({ id: `t-${t.id}`, kind: "Treinamento sem assinatura", label: `${t.title}${t.client ? ` · ${t.client}` : ""}`, tone: "warn", onClick: () => setTab("treinamentos") }));
    devOpen.slice(0, 4).forEach((b) =>
      items.push({ id: `d-${b.id}`, kind: "Desvio em aberto", label: `${b.number}${b.client ? ` · ${b.client}` : ""}`, tone: "warn", onClick: () => setTab("desenvolvimento") }));
    return items.sort((x, y) => (x.tone === y.tone ? 0 : x.tone === "bad" ? -1 : 1));
  }, [lateActs, trNoSign, devOpen]);

  // contagem de alerta por seção (cor só para o que precisa de atenção)
  const sectionBadge = (k: Tab): number | null => {
    if (k === "atividades" || k === "pendencias") return lateActs.length;
    if (k === "desenvolvimento") return devOpen.length;
    if (k === "treinamentos") return trNoSign.length;
    return null;
  };
  const sectionBadgeTone = (k: Tab) =>
    (k === "atividades" || k === "pendencias")
      ? "bg-red-500/15 text-red-600 dark:text-red-400"
      : (k === "desenvolvimento" || k === "treinamentos")
      ? "bg-amber-500/15 text-amber-700 dark:text-amber-400"
      : "bg-muted text-muted-foreground";

  const pendOwner = (a: Activity): string => {
    const s = norm(a.assignee || "");
    if (!s) return "Outros";
    if (/client|cliente/.test(s)) return "Cliente";
    if (/dev|desenv|programa/.test(s)) return "Desenvolvimento";
    if (/consult/.test(s)) return "Consultoria";
    return "Implantação";
  };

  const apply = () => { setF(draft); };
  const clear = () => { setDraft(EMPTY); setF(EMPTY); setLateBucket("all"); setOnlyOverdue(false); };
  const quick = (patch: Partial<Filters>, t?: Tab) => { const n = { ...f, ...patch }; setDraft(n); setF(n); if (t) setTab(t); };
  // abre o relatório focado numa empresa (filtra por cliente e vai para a aba de implantações)
  const openCompany = (name: string) => quick({ client: name }, "implantacoes");

  /* ---- saved reports ---- */
  const persist = (list: Saved[]) => { setSaved(list); localStorage.setItem(SAVED_KEY, JSON.stringify(list)); };
  const saveReport = () => {
    const name = window.prompt("Nome do relatório", `${TABS.find((t) => t.id === tab)?.label} — ${format(new Date(), "MMMM/yyyy", { locale: ptBR })}`);
    if (!name) return;
    persist([{ id: crypto.randomUUID(), name, tab, filters: f, createdAt: new Date().toISOString() }, ...saved]);
    toast.success("Relatório salvo");
  };
  const openReport = (r: Saved) => { setDraft(r.filters); setF(r.filters); setTab(r.tab); toast.success(`Aberto: ${r.name}`); };

  /* ---- export ---- */
  const exportExcel = () => {
    const tag = TABS.find((t) => t.id === tab)!.label.toLowerCase().replace(/\s/g, "-");
    if (tab === "treinamentos") return downloadCSV(`treinamentos`, ["Cliente", "Treinamento", "Tipo", "Data", "Status", "Exige aceite", "Assinatura", "Data assinatura"],
      fTrainings.map((t) => [t.client || "", t.title, VT_LABEL[t.visit_type] || t.visit_type, fmtDT(t.scheduled_at), TR_LABEL[t.status] || t.status, t.requires_acceptance ? "Sim" : "Não", acceptSet.has(t.id) ? "Assinado" : t.requires_acceptance ? "Pendente" : "—", acceptSet.get(t.id) ? fmtDT(acceptSet.get(t.id)!) : ""]));
    if (tab === "desenvolvimento") return downloadCSV(`solicitacoes`, ["Número", "Cliente", "Solicitação", "Data", "Prazo", "Status", "Dias em aberto"],
      fBilling.map((b) => [b.number, b.client, b.title, fmt(b.created_at), fmtDue(b), DEV_LABEL[b.status] || b.status, b.status === "pending" && pd(b.created_at) ? diffDays(today, pd(b.created_at)!) : ""]));
    if (tab === "geral" || tab === "implantacoes" || tab === "executivo" || tab === "responsaveis") return downloadCSV(`implantacoes`, ["Cliente", "Início", "Equipe", "Atividades", "Concluídas", "Atrasadas", "% conclusão", "Situação"],
      projStats.map((p) => [p.s.client_name, fmt(p.s.start_date), (p.s.use_team || []).join(", "), p.total, p.done, p.late, p.progress + "%", PH_LABEL[p.h]]));
    const src = tab === "atividades" ? lateActs : tab === "pendencias" ? pendencias : fActs;
    if (tab === "modulos") return downloadCSV(`modulos`, ["Cliente", "Módulo", "Início previsto", "Finalização prevista", "Finalização real", "% conclusão", "Concluídas", "Total", "Situação", "Motivo de atraso (módulo)", "Motivo de atraso (geral)"],
      fModules.map((r) => [r.sc.client_name, r.m.title, fmt(r.m.planned_start_date), fmt(r.m.planned_end_date), fmt(r.m.actual_end_date), r.pct + "%", r.done, r.total, r.atrasado ? "Atrasado" : "No prazo", r.delay || "", r.schedDelay || ""]));
    downloadCSV(tag, ["Cliente", "Módulo/Etapa", "Atividade", "Responsável", "Data prevista", "Data realizada", "Status", "Dias de atraso"],
      src.map((a) => [a.client, a.module, a.title, a.assignee || "", fmt(a.planned_date), fmt(a.done_date), STATE_LABEL[a.state], a.delay]));
  };

  const filterSummary = Object.entries(f).filter(([, v]) => v).map(([k, v]) => `${k}: ${k === "project" ? schedMap.get(v)?.client_name : v}`).join(" · ");

  /* ---------- segmented-control options (typed so Seg<T> infers the union) ---------- */
  const chronoOptions: [typeof chronoView, string][] = [["grafico", "Gráfico"], ["tabela", "Tabela"], ["projeto", "Por projeto"]];
  const lateOptions: [typeof lateBucket, string][] = [["all", "Todas"], ["0", "Hoje"], ["1-7", "1–7 dias"], ["8-15", "8–15 dias"], ["16-30", "16–30 dias"], ["30+", "+30 dias"]];

  /* ---------- render ---------- */
  return (
    <div className="space-y-6 mgmt-report min-w-0 overflow-x-clip">
      {/* print header */}
      <div className="hidden print:block border-b border-border pb-3 mb-4">
        <div className="text-lg font-semibold">TreinaCheck · Use Sistemas — Relatório: {TABS.find((t) => t.id === tab)?.label}</div>
        <div className="text-xs text-muted-foreground">Gerado em {format(new Date(), "dd/MM/yyyy HH:mm")} · Filtros: {filterSummary || "nenhum"}</div>
      </div>

      {/* header */}
      <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4 print:hidden">
        <div>
          <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight">Relatórios</h2>
          <p className="text-sm text-muted-foreground mt-1">Acompanhe o andamento das implantações, atividades, treinamentos e pendências.</p>
          {updatedAt && <p className="text-xs text-muted-foreground mt-1">Atualizado às {format(updatedAt, "HH:mm")}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={load} disabled={loading}>
            <RefreshCw className={`h-4 w-4 mr-1.5 ${loading ? "animate-spin" : ""}`} />Atualizar
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild><Button variant="outline" size="sm"><FolderOpen className="h-4 w-4 mr-1.5" />Salvos ({saved.length})</Button></DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-72">
              <DropdownMenuItem onClick={saveReport}><Save className="h-4 w-4 mr-2" />Salvar relatório atual</DropdownMenuItem>
              {saved.length > 0 && <DropdownMenuSeparator />}
              {saved.map((r) => (
                <div key={r.id} className="flex items-center gap-1 px-2 py-1.5 text-sm">
                  <button className="flex-1 text-left truncate hover:text-primary" onClick={() => openReport(r)}>{r.name}</button>
                  <button title="Renomear" aria-label="Renomear relatório salvo" className="p-2 min-h-10 min-w-10 grid place-items-center text-muted-foreground hover:text-foreground" onClick={() => { const n = window.prompt("Novo nome", r.name); if (n) persist(saved.map((x) => x.id === r.id ? { ...x, name: n, filters: f, tab } : x)); }}><FileText className="h-3.5 w-3.5" /></button>
                  <button title="Duplicar" aria-label="Duplicar relatório salvo" className="p-2 min-h-10 min-w-10 grid place-items-center text-muted-foreground hover:text-foreground" onClick={() => persist([{ ...r, id: crypto.randomUUID(), name: r.name + " (cópia)" }, ...saved])}><Copy className="h-3.5 w-3.5" /></button>
                  <button title="Excluir" aria-label="Excluir relatório salvo" className="p-2 min-h-10 min-w-10 grid place-items-center text-muted-foreground hover:text-destructive" onClick={async () => { if (await confirmDialog(`Excluir o relatório salvo "${r.name}"?`)) persist(saved.filter((x) => x.id !== r.id)); }}><Trash2 className="h-3.5 w-3.5" /></button>
                </div>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          <DropdownMenu>
            <DropdownMenuTrigger asChild><Button size="sm"><Download className="h-4 w-4 mr-1.5" />Exportar relatório</Button></DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={() => window.print()}><FileText className="h-4 w-4 mr-2" />PDF (formatado)</DropdownMenuItem>
              <DropdownMenuItem onClick={exportExcel}><Download className="h-4 w-4 mr-2" />Excel (dados filtrados)</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <Button variant="outline" size="sm" onClick={() => window.print()}><Printer className="h-4 w-4 mr-1.5" />Imprimir</Button>
        </div>
      </div>

      {/* filters */}
      <div className="rounded-xl border border-border bg-card/60 print:hidden">
        <button onClick={() => setShowFilters((v) => !v)} className="w-full flex items-center justify-between px-4 py-3 text-sm font-medium">
          <span className="flex items-center gap-2"><Filter className="h-4 w-4 text-primary" />Filtros {filterSummary && <Badge variant="secondary" className="font-normal">{Object.values(f).filter(Boolean).length} ativos</Badge>}</span>
          <span className="text-xs text-muted-foreground">{showFilters ? "Ocultar" : "Mostrar"}</span>
        </button>
        {showFilters && (
          <div className="px-4 pb-4 space-y-3">
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
              <Sel label="Cliente" value={draft.client} onChange={(v) => setDraft({ ...draft, client: v })} options={opts.clients.map((c) => [c, c])} />
              <Sel label="Projeto / Implantação" value={draft.project} onChange={(v) => setDraft({ ...draft, project: v })} options={schedules.map((s) => [s.id, `${s.client_name} · ${fmt(s.start_date)}`])} />
              <Sel label="Responsável / Consultor" value={draft.responsible} onChange={(v) => setDraft({ ...draft, responsible: v })} options={opts.responsibles.map((c) => [c, c])} />
              <Sel label="Módulo (etapa)" value={draft.module} onChange={(v) => setDraft({ ...draft, module: v })} options={opts.modules.map((c) => [c, c])} />
              <Sel label="Status do projeto" value={draft.projectStatus} onChange={(v) => setDraft({ ...draft, projectStatus: v })} options={Object.entries(PH_LABEL)} />
              <Sel label="Status das atividades" value={draft.activityStatus} onChange={(v) => setDraft({ ...draft, activityStatus: v })} options={Object.entries(STATE_LABEL)} />
              <label className="text-xs text-muted-foreground space-y-1"><span>Período inicial</span><Input type="date" value={draft.from} onChange={(e) => setDraft({ ...draft, from: e.target.value })} className="h-11" /></label>
              <label className="text-xs text-muted-foreground space-y-1"><span>Período final</span><Input type="date" value={draft.to} onChange={(e) => setDraft({ ...draft, to: e.target.value })} className="h-11" /></label>
              <Sel label="Tipo de atividade" value={draft.visitType} onChange={(v) => setDraft({ ...draft, visitType: v })} options={Object.entries(VT_LABEL)} />
              <Sel label="Situação do treinamento" value={draft.trainingStatus} onChange={(v) => setDraft({ ...draft, trainingStatus: v })} options={Object.entries(TR_LABEL)} />
              <Sel label="Situação das solicitações" value={draft.devStatus} onChange={(v) => setDraft({ ...draft, devStatus: v })} options={Object.entries(DEV_LABEL)} />
              <div className="flex items-end gap-2">
                <Button size="sm" className="flex-1" onClick={apply}>Aplicar</Button>
                <Button size="sm" variant="ghost" onClick={clear} aria-label="Limpar filtros"><X className="h-4 w-4" /></Button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* layout: navegação lateral + conteúdo (padrão de app, menos cliques) */}
      <div className="flex flex-col lg:flex-row gap-5 lg:gap-6 print:flex-col">
        <aside className="lg:w-60 lg:shrink-0 print:hidden">
          <nav aria-label="Seções do relatório" className="flex lg:flex-col gap-1 overflow-x-auto lg:overflow-visible -mx-1 px-1 lg:mx-0 lg:px-0 lg:sticky lg:top-4 pb-2 lg:pb-0">
            {SECTIONS.map((s) => {
              const Icon = s.icon;
              const active = tab === s.key;
              const badge = sectionBadge(s.key);
              return (
                <button key={s.key} type="button" onClick={() => setTab(s.key)}
                  aria-current={active ? "page" : undefined}
                  className={`group flex min-w-[9rem] lg:min-w-0 items-center gap-2.5 rounded-lg border px-3 py-2 text-sm font-medium transition whitespace-nowrap ${active ? "bg-primary text-primary-foreground border-primary shadow-sm" : "bg-card border-border/60 hover:bg-accent hover:text-accent-foreground"}`}>
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="min-w-0 truncate">{s.label}</span>
                  {badge != null && badge > 0 && (
                    <span className={`ml-auto shrink-0 rounded-full px-1.5 py-0.5 text-xs font-semibold tabular-nums ${active ? "bg-primary-foreground/20 text-primary-foreground" : sectionBadgeTone(s.key)}`}>{badge}</span>
                  )}
                </button>
              );
            })}
          </nav>
        </aside>

        <div className="flex-1 min-w-0 space-y-6">
          {/* cabeçalho da seção selecionada */}
          <div className="print:hidden">
            <h3 className="text-xl font-semibold tracking-tight">{SECTIONS.find((s) => s.key === tab)?.label}</h3>
            <p className="text-sm text-muted-foreground">{SECTIONS.find((s) => s.key === tab)?.desc}</p>
          </div>

          {/* faixa de KPIs em destaque — F-pattern; cor saturada reservada a alertas */}
          <KpiStrip
            implantacoes={projStats.length}
            atividadesPct={pct(valid.filter((a) => a.state === "done").length, valid.length)}
            atividadesDone={valid.filter((a) => a.state === "done").length}
            atividadesTotal={valid.length}
            treinDone={trDone.length}
            treinTotal={fTrainings.length}
            atrasadas={lateActs.length}
            desvios={devOpen.length}
            semAssinatura={trNoSign.length}
            onImplantacoes={() => setTab("implantacoes")}
            onCronograma={() => setTab("cronograma")}
            onTreinamentos={() => setTab("treinamentos")}
            onAtividades={() => setTab("atividades")}
            onDesenvolvimento={() => setTab("desenvolvimento")}
          />

          {loading ? (
        <div className="py-20 flex justify-center"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>
      ) : (
        <>
          {tab === "geral" && (
            <div className="space-y-6">
              <PriorityPanel items={priorityItems} />
              <div className="grid lg:grid-cols-2 gap-4">
                <Panel title="Implantações por situação">
                  <HBars data={(Object.keys(PH_LABEL) as ProjHealth[]).map((h) => ({ label: PH_LABEL[h], value: projStats.filter((p) => p.h === h).length, cls: PH_BAR[h], onClick: () => quick({ projectStatus: h }, "implantacoes") }))} />
                </Panel>
                <Panel title="Atividades por status">
                  <HBars data={(["done", "progress", "pending", "late"] as const).map((s) => ({ label: STATE_LABEL[s], value: valid.filter((a) => a.state === s).length, cls: { done: "bg-[#2563EB]", progress: "bg-[#2563EB]", pending: "bg-slate-400", late: "bg-destructive" }[s], onClick: () => s === "late" ? setTab("atividades") : quick({ activityStatus: s }, "cronograma") }))} />
                </Panel>
              </div>
              <section className="space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <h2 className="text-sm font-semibold">Relatórios por empresa</h2>
                  {f.client && <Button variant="ghost" size="sm" className="text-muted-foreground h-7 px-2" onClick={() => setF({ ...f, client: "" })}>Limpar filtro de empresa</Button>}
                </div>
                <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                  {(Object.keys(PH_LABEL) as ProjHealth[]).map((h) => (
                    <span key={h} className="inline-flex items-center gap-1"><span className={`h-2.5 w-2.5 rounded-sm ${PH_CLS[h]}`} />{PH_LABEL[h]}</span>
                  ))}
                </div>
                {byClient.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Nenhuma implantação no filtro atual.</p>
                ) : (
                  <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                    {byClient.map((c) => (
                      <Card key={c.name} className="flex flex-col">
                        <CardContent className="p-4 flex flex-col gap-3">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="font-semibold leading-tight truncate">{c.name}</div>
                              <div className="text-xs text-muted-foreground">{c.stats.length} implantação(ões) · {c.late} atrasada(s)</div>
                            </div>
                            <Badge variant="outline" className={`${PH_CLS[c.health]} shrink-0`}>{PH_LABEL[c.health]}</Badge>
                          </div>
                          <div>
                            <div className="flex justify-between text-xs mb-1"><span className="text-muted-foreground">Avanço médio</span><span className="font-medium">{c.avg}%</span></div>
                            <div className="h-2 rounded-full bg-muted overflow-hidden"><div className={`h-full ${PH_BAR[c.health]}`} style={{ width: `${Math.max(c.avg, 2)}%` }} /></div>
                          </div>
                          <div className="rounded-lg border border-border p-2 bg-card/40">
                            <ProjectBars stats={c.stats} onOpen={(id) => navigate(`/clientes/${id}`)} />
                          </div>
                          <Button variant="outline" size="sm" className="mt-1" onClick={() => openCompany(c.name)}>
                            <FileText className="h-4 w-4 mr-1.5" /> Abrir relatório da empresa
                          </Button>
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}

          {tab === "implantacoes" && (
            <div className="space-y-6">
              <Panel title="Andamento das implantações"><ProjectBars stats={projStats} onOpen={(id) => navigate(`/clientes/${id}`)} /></Panel>
              <Clients embedded />
            </div>
          )}

          {tab === "cronograma" && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <Mini label="Previstas" value={valid.length} />
                <Mini label="Realizadas" value={valid.filter((a) => a.state === "done").length} tone="info" />
                <Mini label="Atrasadas" value={lateActs.length} tone="bad" onClick={() => setTab("atividades")} />
                <Mini label="Futuras" value={valid.filter((a) => a.state !== "done" && pd(a.planned_date) && pd(a.planned_date)! >= today).length} />
              </div>
              <Seg value={chronoView} onChange={setChronoView} options={chronoOptions} />
              {chronoView === "grafico" && (
                <div className="grid lg:grid-cols-2 gap-4">
                  <Panel title="Planejado x Realizado (por mês)"><PlanVsDone acts={valid} /></Panel>
                  <Panel title="Evolução acumulada da implantação"><Evolution acts={valid} /></Panel>
                </div>
              )}
              {chronoView === "tabela" && <ActTable acts={fActs} />}
              {chronoView === "projeto" && (
                <div className="space-y-3">
                  {projStats.map((p) => (
                    <Panel key={p.s.id} title={`${p.s.client_name} — ${p.progress}%`}>
                      <ActTable acts={fActs.filter((a) => a.scheduleId === p.s.id)} compact />
                    </Panel>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === "atividades" && (
            <div className="space-y-4">
              <Panel title="Atividades atrasadas por período">
                <HBars data={(["0", "1-7", "8-15", "16-30", "30+"] as const).map((k) => ({
                  label: k === "0" ? "Hoje" : k === "30+" ? "Mais de 30 dias" : `${k} dias`,
                  value: lateActs.filter((a) => bucketOf(a.delay) === k).length, cls: "bg-destructive", onClick: () => setLateBucket(k),
                }))} />
              </Panel>
              <Seg value={lateBucket} onChange={setLateBucket} options={lateOptions} />
              <ActTable acts={lateActs.filter((a) => lateBucket === "all" || bucketOf(a.delay) === lateBucket)} showPriority />
            </div>
          )}

          {tab === "treinamentos" && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-7 gap-3">
                <Mini label="Total" value={fTrainings.length} />
                <Mini label="Agendados" value={fTrainings.filter((t) => !["concluido", "cancelado"].includes(t.status)).length} />
                <Mini label="Realizados" value={trDone.length} tone="info" />
                <Mini label="Cancelados" value={fTrainings.filter((t) => t.status === "cancelado").length} />
                <Mini label="Pendentes" value={fTrainings.filter((t) => !["concluido", "cancelado"].includes(t.status) && new Date(t.scheduled_at) < new Date()).length} tone="warn" />
                <Mini label="Com assinatura" value={trDone.filter((t) => acceptSet.has(t.id)).length} tone="good" />
                <Mini label="Sem assinatura" value={trNoSign.length} tone="bad" />
              </div>
              <Panel title="Treinamentos realizados por mês"><MonthBars dates={trDone.map((t) => t.scheduled_at)} /></Panel>
              <TableWrap head={["Cliente", "Treinamento", "Tipo", "Data", "Duração", "Status", "Assinatura", "Data assinatura"]}>
                {fTrainings.sort((a, b) => b.scheduled_at.localeCompare(a.scheduled_at)).map((t) => {
                  const missing = t.status === "concluido" && t.requires_acceptance && !acceptSet.has(t.id);
                  return (
                    <tr key={t.id} onClick={() => navigate(`/treinamento/${t.id}`)} className={`cursor-pointer hover:bg-muted/40 ${missing ? "bg-destructive/5" : ""}`}>
                      <td className="px-3 py-2">{t.client || "—"}</td><td className="px-3 py-2 font-medium">{t.title}</td>
                      <td className="px-3 py-2">{VT_LABEL[t.visit_type] || t.visit_type}</td><td className="px-3 py-2 tabular-nums">{fmtDT(t.scheduled_at)}</td>
                      <td className="px-3 py-2 tabular-nums">{t.duration_minutes} min</td>
                      <td className="px-3 py-2"><Badge variant="outline">{TR_LABEL[t.status] || t.status}</Badge></td>
                      <td className="px-3 py-2">{!t.requires_acceptance ? <span className="text-muted-foreground">Não exige</span> : acceptSet.has(t.id) ? <Badge variant="outline" className={PH_CLS.ok}>Assinado</Badge> : <Badge variant="outline" className={PH_CLS.late}>Pendente</Badge>}</td>
                      <td className="px-3 py-2 tabular-nums">{acceptSet.get(t.id) ? fmtDT(acceptSet.get(t.id)!) : "—"}</td>
                    </tr>
                  );
                })}
              </TableWrap>
            </div>
          )}

          {tab === "desenvolvimento" && (
            <div className="space-y-4">
              <p className="text-xs text-muted-foreground">Baseado nas Solicitações a cobrar. Prazo = fim da semana da solicitação.</p>
              <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                <Mini label="Total" value={fBilling.length} />
                <Mini label="Abertas" value={devOpen.length} tone="warn" onClick={() => quick({ devStatus: "pending" })} />
                <Mini label="Concluídas" value={fBilling.filter((b) => b.status === "delivered").length} tone="good" onClick={() => quick({ devStatus: "delivered" })} />
                <Mini label="Reprogramadas" value={fBilling.filter((b) => b.status === "rescheduled").length} onClick={() => quick({ devStatus: "rescheduled" })} />
                <Mini label="Atrasadas" value={devLate.length} tone="bad" />
              </div>
              <Panel title="Distribuição por status">
                <HBars data={Object.entries(DEV_LABEL).map(([k, l]) => ({ label: l, value: fBilling.filter((b) => b.status === k).length, cls: k === "delivered" ? "bg-emerald-500" : k === "pending" ? "bg-amber-500" : "bg-slate-400", onClick: () => quick({ devStatus: k }) }))} />
              </Panel>
              <TableWrap head={["Nº", "Cliente", "Solicitação", "Data", "Prazo", "Status", "Dias em aberto"]}>
                {fBilling.sort((a, b) => b.created_at.localeCompare(a.created_at)).map((b) => {
                  const late = b.status === "pending" && (() => { const d = devDue(b); return !!d && d < today; })();
                  return (
                    <tr key={b.id} className={late ? "bg-destructive/5" : ""}>
                      <td className="px-3 py-2 tabular-nums font-medium">{b.number}</td><td className="px-3 py-2">{b.client}</td><td className="px-3 py-2">{b.title}</td>
                      <td className="px-3 py-2 tabular-nums">{fmt(b.created_at)}</td><td className={`px-3 py-2 tabular-nums ${late ? "text-destructive font-medium" : ""}`}>{fmtDue(b)}</td>
                      <td className="px-3 py-2"><Badge variant="outline">{DEV_LABEL[b.status] || b.status}</Badge></td>
                      <td className="px-3 py-2 tabular-nums">{b.status === "pending" && pd(b.created_at) ? diffDays(today, pd(b.created_at)!) : "—"}</td>
                    </tr>
                  );
                })}
              </TableWrap>
            </div>
          )}

          {tab === "pendencias" && (() => {
            const list = pendencias.filter((a) => !onlyOverdue || a.state === "late");
            const owners = ["Cliente", "Consultoria", "Desenvolvimento", "Implantação", "Outros"];
            return (
              <div className="space-y-4">
                <div className="grid lg:grid-cols-2 gap-4">
                  <Panel title="Pendências por responsável"><HBars data={owners.map((o) => ({ label: o, value: list.filter((a) => pendOwner(a) === o).length, cls: "bg-primary" }))} /></Panel>
                  <Panel title="Pendências por status"><HBars data={(["late", "progress", "pending"] as const).map((s) => ({ label: STATE_LABEL[s], value: list.filter((a) => a.state === s).length, cls: s === "late" ? "bg-destructive" : s === "progress" ? "bg-[#2563EB]" : "bg-slate-400", onClick: () => quick({ activityStatus: s }) }))} /></Panel>
                </div>
                <label className="inline-flex items-center gap-2 text-sm"><input type="checkbox" checked={onlyOverdue} onChange={(e) => setOnlyOverdue(e.target.checked)} className="accent-primary" />Somente vencidas</label>
                <ActTable acts={list} showPriority />
              </div>
            );
          })()}

          {tab === "responsaveis" && (
            <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
              {fSchedules.map((s) => {
                const byMod = new Map<string, Set<string>>();
                activities.filter((a) => a.scheduleId === s.id && a.assignee).forEach((a) => { if (!byMod.has(a.module)) byMod.set(a.module, new Set()); byMod.get(a.module)!.add(a.assignee!); });
                return (
                  <div key={s.id} className="rounded-xl border border-border bg-card/60 p-4">
                    <div className="text-center">
                      <div className="inline-block rounded-lg border border-primary/40 bg-primary/10 px-3 py-1.5 text-sm font-semibold">{s.client_name}</div>
                      <div className="mx-auto h-4 w-px bg-border" />
                      <div className="flex flex-wrap justify-center gap-1.5">
                        {(s.use_team || []).length ? s.use_team!.map((m) => <span key={m} className="rounded-md border border-border bg-background px-2 py-1 text-xs">{m}</span>) : <span className="text-xs text-muted-foreground">Equipe não definida</span>}
                      </div>
                    </div>
                    {byMod.size > 0 && (
                      <div className="mt-4 border-t border-border pt-3 space-y-1.5">
                        <div className="text-xs uppercase tracking-wider text-muted-foreground">Responsáveis por módulo</div>
                        {[...byMod].map(([m, set]) => (
                          <div key={m} className="flex justify-between gap-2 text-xs"><span className="text-muted-foreground truncate">{m}</span><span className="font-medium text-right">{[...set].join(", ")}</span></div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
              <Panel title="Desempenho operacional por responsável" className="md:col-span-2 xl:col-span-3">
                <TableWrap head={["Responsável", "Projetos", "Atribuídas", "Concluídas", "Pendentes", "Atrasadas", "% concluído"]}>
                  {opts.responsibles.map((r) => {
                    const a = valid.filter((x) => x.assignee === r);
                    const proj = new Set([...a.map((x) => x.scheduleId), ...fSchedules.filter((s) => (s.use_team || []).includes(r)).map((s) => s.id)]);
                    const d = a.filter((x) => x.state === "done").length;
                    return (
                      <tr key={r} className="hover:bg-muted/40 cursor-pointer" onClick={() => quick({ responsible: r }, "cronograma")}>
                        <td className="px-3 py-2 font-medium">{r}</td><td className="px-3 py-2 tabular-nums">{proj.size}</td><td className="px-3 py-2 tabular-nums">{a.length}</td>
                        <td className="px-3 py-2 tabular-nums">{d}</td><td className="px-3 py-2 tabular-nums">{a.length - d}</td>
                        <td className="px-3 py-2 tabular-nums text-destructive">{a.filter((x) => x.state === "late").length}</td><td className="px-3 py-2 tabular-nums">{pct(d, a.length)}%</td>
                      </tr>
                    );
                  })}
                </TableWrap>
              </Panel>
            </div>
          )}

          {tab === "executivo" && <Executive stats={projStats} acts={valid} trainings={fTrainings} trNoSign={trNoSign} devOpen={devOpen} devLate={devLate} />}
          {tab === "modulos" && (
            <section className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold">Progresso por módulo</h2>
                <span className="text-xs text-muted-foreground">{fModules.length} módulo(s) em {fSchedules.length} implantação(ões)</span>
              </div>
              {fModules.length === 0 && <p className="text-sm text-muted-foreground">Nenhum módulo para os filtros atuais.</p>}
              <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {fModules.map((r) => (
                  <Card key={r.m.id}>
                    <CardContent className="p-4 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-semibold leading-tight">{r.m.title}</div>
                          <div className="text-xs text-muted-foreground">{r.sc.client_name}</div>
                        </div>
                        <Donut data={[{ label: "Concluído", value: r.done, cls: r.pct === 100 ? "bg-emerald-500" : r.atrasado ? "bg-destructive" : "bg-sky-500" }, { label: "Pendente", value: Math.max(r.total - r.done, 0), cls: "bg-muted" }]} size={72} />
                      </div>
                      <div>
                        <div className="flex justify-between text-xs mb-1"><span className="text-muted-foreground">Avanço</span><span className="font-medium">{r.pct}% · {r.done}/{r.total}</span></div>
                        <div className="h-2 rounded-full bg-muted overflow-hidden"><div className={`h-full ${r.pct === 100 ? "bg-emerald-500" : r.atrasado ? "bg-destructive" : "bg-sky-500"}`} style={{ width: `${Math.max(r.pct, 2)}%` }} /></div>
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-xs text-muted-foreground">
                        <div>Início previsto: <span className="text-foreground">{fmt(r.m.planned_start_date)}</span></div>
                        <div>Finalização prev.: <span className="text-foreground">{fmt(r.m.planned_end_date)}</span></div>
                        <div>Finalização real: <span className="text-foreground">{fmt(r.m.actual_end_date)}</span></div>
                        <div className={r.atrasado ? "text-destructive font-medium" : ""}>{r.atrasado ? "Atrasado" : "No prazo"}</div>
                      </div>
                      {r.delay?.trim() && <p className="text-xs text-destructive">⚠ Motivo do atraso do módulo: {r.delay.trim()}</p>}
                      {r.schedDelay && <p className="text-xs text-amber-700 dark:text-amber-300">Atraso geral ({r.sc.client_name}): {r.schedDelay}</p>}
                    </CardContent>
                  </Card>
                ))}
              </div>
            </section>
          )}
        </>
      )}
        </div>
      </div>
    </div>
  );
}

const bucketOf = (d: number) => (d === 0 ? "0" : d <= 7 ? "1-7" : d <= 15 ? "8-15" : d <= 30 ? "16-30" : "30+");
const priorityOf = (d: number) => (d > 15 ? ["Alta", "late"] : d > 7 ? ["Média", "warn"] : ["Baixa", "idle"]) as [string, ProjHealth];

/* ---------- executive ---------- */
function Executive({ stats, acts, trainings, trNoSign, devOpen, devLate }: {
  stats: { s: Schedule; h: ProjHealth; progress: number; total: number; done: number; late: number }[];
  acts: Activity[]; trainings: Training[]; trNoSign: Training[]; devOpen: Billing[]; devLate: Billing[];
}) {
  const done = acts.filter((a) => a.state === "done").length;
  const late = acts.filter((a) => a.state === "late");
  const overall: ProjHealth = !acts.length ? "idle" : done === acts.length ? "done" : late.length >= 3 ? "late" : late.length ? "warn" : "ok";
  const next = acts.filter((a) => a.state !== "done" && a.state !== "late" && a.planned_date).sort((a, b) => a.planned_date!.localeCompare(b.planned_date!)).slice(0, 8);
  const points = [
    late.length && `${late.length} atividade(s) estão atrasadas`,
    stats.filter((s) => s.h === "late").length && `${stats.filter((s) => s.h === "late").length} implantação(ões) em atraso`,
    trNoSign.length && `${trNoSign.length} treinamento(s) realizados estão sem assinatura`,
    devLate.length && `${devLate.length} solicitação(ões) ultrapassaram o prazo`,
    late.filter((a) => /client|cliente/i.test(a.assignee || "")).length && `${late.filter((a) => /client|cliente/i.test(a.assignee || "")).length} pendência(s) do cliente estão vencidas`,
  ].filter(Boolean) as string[];
  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-border bg-card/60 p-5 flex flex-col md:flex-row md:items-center gap-5">
        <div className="flex-1">
          <div className="text-xs uppercase tracking-wider text-muted-foreground">Status geral</div>
          <div className="flex items-center gap-3 mt-1"><span className="text-4xl font-semibold tabular-nums">{pct(done, acts.length)}%</span><Badge variant="outline" className={PH_CLS[overall]}>{PH_LABEL[overall]}</Badge></div>
          <div className="mt-3 h-2 rounded-full bg-muted overflow-hidden"><div className={`h-full ${PH_BAR[overall]}`} style={{ width: `${pct(done, acts.length)}%` }} /></div>
          <p className="text-xs text-muted-foreground mt-2">{stats.length === 1 ? stats[0].s.client_name : `${stats.length} implantações no filtro atual`}</p>
        </div>
        <div className="grid grid-cols-3 gap-3 md:w-[420px]">
          <Mini label="Concluídas" value={done} tone="info" /><Mini label="Pendentes" value={acts.length - done} /><Mini label="Atrasadas" value={late.length} tone="bad" />
          <Mini label="Treinamentos realizados" value={trainings.filter((t) => t.status === "concluido").length} /><Mini label="Pendências abertas" value={acts.length - done} /><Mini label="Solicitações abertas" value={devOpen.length} />
        </div>
      </div>
      <div className="grid lg:grid-cols-2 gap-4">
        <Panel title="Pontos de atenção">
          {points.length ? <ul className="space-y-2">{points.map((p) => <li key={p} className="flex gap-2 text-sm"><AlertCircle className="h-4 w-4 text-destructive shrink-0 mt-0.5" />{p}</li>)}</ul> : <p className="text-sm text-muted-foreground">Nenhum ponto crítico no filtro atual.</p>}
        </Panel>
        <Panel title="Próximos passos">
          {next.length ? <ul className="divide-y divide-border">{next.map((a) => (
            <li key={a.id} className="py-2 flex justify-between gap-3 text-sm"><span className="min-w-0"><span className="font-medium">{a.title}</span><span className="block text-xs text-muted-foreground truncate">{a.client} · {a.module}{a.assignee ? ` · ${a.assignee}` : ""}</span></span><span className="tabular-nums text-xs text-muted-foreground shrink-0">{fmt(a.planned_date)}</span></li>
          ))}</ul> : <p className="text-sm text-muted-foreground">Sem atividades futuras previstas.</p>}
        </Panel>
      </div>
      <Panel title="Andamento por implantação"><ProjectBars stats={stats} /></Panel>
    </div>
  );
}

/* ---------- ui pieces ---------- */
function Sel({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: [string, string][] }) {
  return (
    <label className="text-xs text-muted-foreground space-y-1 min-w-0">
      <span>{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)} className="w-full h-9 rounded-md border border-input bg-background px-2 text-sm text-foreground">
        <option value="">Todos</option>
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </label>
  );
}

function Mini({ label, value, tone, onClick }: { label: string; value: number; tone?: "bad" | "good" | "warn" | "info"; onClick?: () => void }) {
  const c = tone === "bad" ? "text-destructive" : tone === "good" ? "text-emerald-800 dark:text-emerald-400" : tone === "warn" ? "text-amber-800 dark:text-amber-400" : tone === "info" ? "text-sky-800 dark:text-sky-400" : "text-foreground";
  return (
    <button onClick={onClick} disabled={!onClick} className={`rounded-lg border border-border bg-card/60 p-3 text-left ${onClick ? "hover:border-primary/40" : "cursor-default"}`}>
      <div className={`text-2xl font-semibold tabular-nums ${c}`}>{value}</div>
      <div className="text-[11px] text-muted-foreground mt-0.5 leading-tight">{label}</div>
    </button>
  );
}

function Panel({ title, children, className = "" }: { title: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={`w-full min-w-0 rounded-xl border border-border bg-card/60 p-4 break-inside-avoid ${className}`}>
      <h3 className="mb-3 break-words text-sm font-semibold">{title}</h3>{children}
    </section>
  );
}

// Faixa de KPIs em destaque (topo do relatório). Cor saturada só para alertas.
function KpiStrip(p: {
  implantacoes: number;
  atividadesPct: number;
  atividadesDone: number;
  atividadesTotal: number;
  treinDone: number;
  treinTotal: number;
  atrasadas: number;
  desvios: number;
  semAssinatura: number;
  onImplantacoes: () => void;
  onCronograma: () => void;
  onTreinamentos: () => void;
  onAtividades: () => void;
  onDesenvolvimento: () => void;
}) {
  const cards: {
    key: string; title: string; value: string; sub?: string; hero?: boolean;
    tone?: "neutral" | "bad" | "warn" | "muted"; onClick?: () => void;
  }[] = [
    { key: "imp", title: "Implantações ativas", value: String(p.implantacoes), sub: "em andamento", hero: true, onClick: p.onImplantacoes },
    { key: "ativ", title: "Atividades concluídas", value: `${p.atividadesPct}%`, sub: `${p.atividadesDone} de ${p.atividadesTotal}`, onClick: p.onCronograma },
    { key: "trein", title: "Treinamentos concluídos", value: String(p.treinDone), sub: `${p.treinTotal} previstos`, onClick: p.onTreinamentos },
    { key: "atr", title: "Atividades atrasadas", value: String(p.atrasadas), sub: "precisam de ação", tone: "bad", onClick: p.onAtividades },
    { key: "desv", title: "Desvios em aberto", value: String(p.desvios), sub: "não resolvidos", tone: "warn", onClick: p.onDesenvolvimento },
    { key: "sem", title: "Treinam. sem assinatura", value: String(p.semAssinatura), sub: "pendentes", tone: "muted" },
  ];
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
      {cards.map((c) => {
        const toneCls = c.tone === "bad"
          ? "border-red-300/70 bg-red-50 dark:bg-red-950/25 dark:border-red-900/50"
          : c.tone === "warn"
          ? "border-amber-300/70 bg-amber-50 dark:bg-amber-950/25 dark:border-amber-900/50"
          : c.tone === "muted"
          ? "border-dashed"
          : "";
        const valueCls = c.tone === "bad"
          ? "text-red-600 dark:text-red-400"
          : c.tone === "warn"
          ? "text-amber-700 dark:text-amber-400"
          : "text-foreground";
        return (
          <button key={c.key} type="button" onClick={c.onClick}
            className={`text-left rounded-xl border bg-card p-3 sm:p-4 transition hover:shadow-sm hover:border-primary/40 ${c.hero ? "border-l-4 border-l-primary" : ""} ${toneCls} ${c.onClick ? "cursor-pointer" : "cursor-default"}`}>
            <div className="text-[11px] uppercase tracking-wider text-muted-foreground leading-tight">{c.title}</div>
            <div className={`mt-1.5 font-bold tabular-nums tracking-tight ${c.hero ? "text-3xl sm:text-4xl" : "text-2xl sm:text-3xl"} ${valueCls}`}>{c.value}</div>
            {c.sub && <div className="text-xs text-muted-foreground mt-0.5">{c.sub}</div>}
          </button>
        );
      })}
    </div>
  );
}

// Painel "Próximas ações": consolida o que exige atenção agora (to-do prioritário)
function PriorityPanel({ items }: { items: PriorityItem[] }) {
  return (
    <Panel title="Próximas ações" className={items.length ? "border-red-200/70 dark:border-red-900/40" : ""}>
      {items.length === 0 ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground"><CheckCircle2 className="h-4 w-4 text-emerald-500" /> Nenhuma ação pendente no momento. 🎉</p>
      ) : (
        <ul className="divide-y divide-border/60 -my-1">
          {items.map((it) => (
            <li key={it.id}>
              <button type="button" onClick={it.onClick} className="w-full flex items-center gap-3 py-2 text-left rounded-md px-1 -mx-1 hover:bg-muted/50 transition-colors">
                <span className={`h-2.5 w-2.5 rounded-full shrink-0 ${it.tone === "bad" ? "bg-red-500" : "bg-amber-500"}`} />
                <span className="min-w-0 flex-1">
                  <span className="block text-[11px] uppercase tracking-wide text-muted-foreground">{it.kind}</span>
                  <span className="block text-sm font-medium truncate">{it.label}</span>
                </span>
                {it.sub && <span className={`text-xs font-semibold shrink-0 tabular-nums ${it.tone === "bad" ? "text-red-600 dark:text-red-400" : "text-amber-700 dark:text-amber-400"}`}>{it.sub}</span>}
                <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function Seg<T extends string>({ value, onChange, options }: { value: T; onChange: Dispatch<SetStateAction<T>>; options: [T, string][] }) {
  return (
    <div className="inline-flex flex-wrap rounded-lg border border-border p-0.5 bg-card/60 print:hidden">
      {options.map(([v, l]) => (
        <button key={v} onClick={() => onChange(v)} className={`px-3 py-1.5 text-xs rounded-md ${value === v ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}>{l}</button>
      ))}
    </div>
  );
}

function TableWrap({ head, children }: { head: string[]; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-border overflow-x-auto bg-card/60">
      <table className="w-full text-sm min-w-[720px]">
        <thead className="bg-muted/50 text-xs text-muted-foreground"><tr>{head.map((h) => <th key={h} className="px-3 py-2 text-left font-medium whitespace-nowrap">{h}</th>)}</tr></thead>
        <tbody className="divide-y divide-border">{children}</tbody>
      </table>
    </div>
  );
}

function ActTable({ acts, showPriority, compact }: { acts: Activity[]; showPriority?: boolean; compact?: boolean }) {
  const navigate = useNavigate();
  const head = ["Cliente", "Módulo/Etapa", "Atividade", "Responsável", "Prevista", "Realizada", "Status", "Atraso", ...(showPriority ? ["Prioridade"] : [])];
  if (!acts.length) return <p className="text-sm text-muted-foreground py-6 text-center">Nenhuma atividade encontrada.</p>;
  const list = compact ? acts : acts.slice(0, 500);
  return (
    <TableWrap head={compact ? head.slice(1) : head}>
      {list.map((a) => {
        const [pl, pt] = priorityOf(a.delay);
        return (
          <tr key={a.id} className="hover:bg-muted/40 cursor-pointer" onClick={() => navigate(`/cronogramas/${a.scheduleId}`)}>
            {!compact && <td className="px-3 py-2 whitespace-nowrap">{a.client}</td>}
            <td className="px-3 py-2 text-muted-foreground">{a.module}</td><td className="px-3 py-2 font-medium">{a.title}</td>
            <td className="px-3 py-2">{a.assignee || "—"}</td><td className="px-3 py-2 tabular-nums">{fmt(a.planned_date)}</td><td className="px-3 py-2 tabular-nums">{fmt(a.done_date)}</td>
            <td className="px-3 py-2">
              <Badge variant="outline" className={STATE_CLS[a.state]}>{STATE_LABEL[a.state]}</Badge>
              {a.lateWarning && (
                <span
                  className="ml-1.5 inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold"
                  style={{ backgroundColor: "#D977061F", color: "#D97706", border: "1px solid #D9770666" }}
                  title="Tarefa em andamento que passou da data prevista"
                >
                  Fora do prazo
                </span>
              )}
            </td>
            <td className={`px-3 py-2 tabular-nums ${a.delay ? "text-destructive font-medium" : "text-muted-foreground"}`}>{a.delay ? `${a.delay} d` : "—"}</td>
            {showPriority && <td className="px-3 py-2"><Badge variant="outline" className={PH_CLS[pt]}>{pl}</Badge></td>}
          </tr>
        );
      })}
    </TableWrap>
  );
}

function ProjectBars({ stats, onOpen }: { stats: { s: Schedule; h: ProjHealth; progress: number; total: number; done: number; late: number }[]; onOpen?: (id: string) => void }) {
  if (!stats.length) return <p className="text-sm text-muted-foreground">Nenhuma implantação no filtro.</p>;
  return (
    <div className="space-y-2.5">
      {[...stats].sort((a, b) => b.late - a.late || a.progress - b.progress).map((p) => (
        <button key={p.s.id} onClick={() => onOpen?.(p.s.id)} className="w-full grid grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[200px_minmax(0,1fr)_auto] items-center gap-3 text-left group">
          <span className="text-sm font-medium truncate group-hover:text-primary">{p.s.client_name}</span>
          <Tooltip><TooltipTrigger asChild>
            <span className="hidden sm:block h-2.5 rounded-full bg-muted overflow-hidden"><span className={`block h-full ${PH_BAR[p.h]}`} style={{ width: `${Math.max(p.progress, 2)}%` }} /></span>
          </TooltipTrigger><TooltipContent>{p.done}/{p.total} concluídas · {p.late} atrasadas</TooltipContent></Tooltip>
          <span className="flex items-center gap-2"><span className="text-sm tabular-nums w-10 text-right">{p.progress}%</span><Badge variant="outline" className={`${PH_CLS[p.h]} hidden md:inline-flex`}>{PH_LABEL[p.h]}</Badge>{onOpen && <ChevronRight className="h-4 w-4 text-muted-foreground print:hidden" />}</span>
        </button>
      ))}
    </div>
  );
}

function HBars({ data }: { data: { label: string; value: number; cls: string; onClick?: () => void }[] }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <div className="space-y-2">
      {data.map((d) => (
        <Tooltip key={d.label}><TooltipTrigger asChild>
          <button onClick={d.onClick} disabled={!d.onClick} className="w-full grid grid-cols-[120px_minmax(0,1fr)_40px] items-center gap-2 text-left text-xs group">
            <span className="text-muted-foreground truncate group-hover:text-foreground">{d.label}</span>
            <span className="h-5 rounded bg-muted/60 overflow-hidden"><span className={`block h-full ${d.cls} transition-all group-hover:opacity-80`} style={{ width: `${(d.value / max) * 100}%` }} /></span>
            <span className="tabular-nums text-right font-medium">{d.value}</span>
          </button>
        </TooltipTrigger><TooltipContent>{d.label}: {d.value}{d.onClick ? " · clique para filtrar" : ""}</TooltipContent></Tooltip>
      ))}
    </div>
  );
}

function Donut({ data, size = 128 }: { data: { label: string; value: number; cls: string; onClick?: () => void }[]; size?: number }) {
  const total = data.reduce((s, d) => s + d.value, 0);
  const COLORS: Record<string, string> = { "bg-emerald-500": "stroke-emerald-500", "bg-amber-500": "stroke-amber-500", "bg-destructive": "stroke-destructive", "bg-sky-500": "stroke-sky-500", "bg-slate-400": "stroke-slate-400" };
  let acc = 0;
  const r = 40, c = 2 * Math.PI * r;
  return (
    <div className="flex min-w-0 flex-col gap-4 sm:flex-row sm:items-center sm:gap-6">
      <svg viewBox="0 0 100 100" style={{ width: size, height: size }} className="mx-auto shrink-0 -rotate-90 sm:mx-0">
        <circle cx="50" cy="50" r={r} fill="none" className="stroke-muted" strokeWidth="14" />
        {total > 0 && data.map((d) => {
          const len = (d.value / total) * c; const off = acc; acc += len;
          return d.value ? <circle key={d.label} cx="50" cy="50" r={r} fill="none" strokeWidth="14" strokeDasharray={`${len} ${c - len}`} strokeDashoffset={-off} className={`${COLORS[d.cls] || "stroke-primary"} cursor-pointer hover:opacity-80`} onClick={d.onClick}><title>{`${d.label}: ${d.value}`}</title></circle> : null;
        })}
      </svg>
      <div className="w-full min-w-0 flex-1 space-y-1.5">
        {data.map((d) => (
          <button key={d.label} onClick={d.onClick} className="flex w-full min-w-0 items-center justify-between gap-2 text-xs hover:text-primary">
            <span className="flex min-w-0 items-center gap-2"><span className={`h-2.5 w-2.5 shrink-0 rounded-sm ${d.cls}`} /><span className="min-w-0 truncate">{d.label}</span></span>
            <span className="shrink-0 tabular-nums font-medium">{d.value} <span className="text-muted-foreground">({pct(d.value, total)}%)</span></span>
          </button>
        ))}
      </div>
    </div>
  );
}

function monthKeys(dates: string[]) {
  // Só chaves "yyyy-mm" de verdade: uma data corrompida ("20262-01-16") viraria
  // "20262-0" e quebrava a formatação do gráfico.
  const ks = [...new Set(dates.map((d) => d.slice(0, 7)))].filter((k) => /^\d{4}-\d{2}$/.test(k)).sort();
  return ks.slice(-12);
}
function MonthBars({ dates }: { dates: string[] }) {
  const ks = monthKeys(dates);
  if (!ks.length) return <p className="text-sm text-muted-foreground">Sem dados no período.</p>;
  const counts = ks.map((k) => dates.filter((d) => d.startsWith(k)).length);
  const max = Math.max(1, ...counts);
  return (
    <div className="flex items-end gap-2 h-40">
      {ks.map((k, i) => (
        <Tooltip key={k}><TooltipTrigger asChild>
          <div className="flex-1 flex flex-col items-center gap-1 h-full justify-end">
            <span className="text-xs tabular-nums">{counts[i]}</span>
            <div className="w-full rounded-t bg-primary hover:opacity-80" style={{ height: `${(counts[i] / max) * 100}%` }} />
            <span className="text-xs text-muted-foreground">{formatarData(k + "-01", "MMM/yy", k)}</span>
          </div>
        </TooltipTrigger><TooltipContent>{counts[i]} em {formatarData(k + "-01", "MMMM yyyy", k)}</TooltipContent></Tooltip>
      ))}
    </div>
  );
}
function PlanVsDone({ acts }: { acts: Activity[] }) {
  const ks = monthKeys([...acts.map((a) => a.planned_date || "").filter(Boolean), ...acts.map((a) => a.done_date || "").filter(Boolean)]);
  if (!ks.length) return <p className="text-sm text-muted-foreground">Sem datas previstas.</p>;
  const plan = ks.map((k) => acts.filter((a) => a.planned_date?.startsWith(k)).length);
  const done = ks.map((k) => acts.filter((a) => a.state === "done" && a.done_date?.startsWith(k)).length);
  const max = Math.max(1, ...plan, ...done);
  return (
    <div>
      <div className="flex items-end gap-2 h-40">
        {ks.map((k, i) => (
          <Tooltip key={k}><TooltipTrigger asChild>
            <div className="flex-1 flex flex-col items-center gap-1 h-full justify-end">
              <div className="w-full flex items-end gap-0.5 h-full">
                <div className="flex-1 rounded-t bg-slate-400" style={{ height: `${(plan[i] / max) * 100}%` }} />
                <div className="flex-1 rounded-t bg-primary" style={{ height: `${(done[i] / max) * 100}%` }} />
              </div>
              <span className="text-xs text-muted-foreground">{formatarData(k + "-01", "MMM/yy", k)}</span>
            </div>
          </TooltipTrigger><TooltipContent>Planejado {plan[i]} · Realizado {done[i]}</TooltipContent></Tooltip>
        ))}
      </div>
      <div className="flex gap-4 mt-2 text-xs text-muted-foreground"><span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-slate-400" />Planejado</span><span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-primary" />Realizado</span></div>
    </div>
  );
}
function Evolution({ acts }: { acts: Activity[] }) {
  const ks = monthKeys(acts.map((a) => a.planned_date || "").filter(Boolean));
  if (!ks.length || !acts.length) return <p className="text-sm text-muted-foreground">Sem dados.</p>;
  const n = acts.length;
  const planned = ks.map((k) => acts.filter((a) => a.planned_date && a.planned_date.slice(0, 7) <= k).length / n * 100);
  const real = ks.map((k) => acts.filter((a) => a.state === "done" && (a.done_date || "").slice(0, 7) <= k && a.done_date).length / n * 100);
  const W = 300, H = 120, x = (i: number) => (ks.length === 1 ? W / 2 : (i / (ks.length - 1)) * W), y = (v: number) => H - (v / 100) * H;
  const path = (arr: number[]) => arr.map((v, i) => `${i ? "L" : "M"}${x(i)},${y(v)}`).join(" ");
  return (
    <div>
      <svg viewBox={`-6 -6 ${W + 12} ${H + 12}`} className="w-full h-40">
        {[0, 50, 100].map((g) => <line key={g} x1="0" x2={W} y1={y(g)} y2={y(g)} className="stroke-border" strokeDasharray="3 3" />)}
        <path d={path(planned)} fill="none" className="stroke-muted-foreground" strokeWidth="2" strokeDasharray="4 3" />
        <path d={path(real)} fill="none" className="stroke-primary" strokeWidth="2.5" />
        {real.map((v, i) => <circle key={i} cx={x(i)} cy={y(v)} r="3.5" className="fill-primary"><title>{`${ks[i]}: realizado ${Math.round(v)}% · planejado ${Math.round(planned[i])}%`}</title></circle>)}
      </svg>
      <div className="flex justify-between text-xs text-muted-foreground">{ks.map((k) => <span key={k}>{formatarData(k + "-01", "MMM/yy", k)}</span>)}</div>
    </div>
  );
}
