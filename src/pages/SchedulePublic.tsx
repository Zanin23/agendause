import { useEffect, useMemo, useCallback, useState, type ReactNode } from "react";
import { useParams } from "react-router-dom";
import { format, isValid, parseISO } from "date-fns";
import type { LucideIcon } from "lucide-react";
import { ptBR } from "date-fns/locale";
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  Circle,
  Clock3,
  Flag,
  Layers,
  ListChecks,
  Loader2,
  RefreshCw,
  Printer,
  FileSignature,
  Stamp,
  Ban,
  BadgeCheck,
  X,
} from "lucide-react";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { SEO } from "@/components/SEO";
import logoAsset from "@/assets/logo-use-sistemas.png.asset.json";
import { supabase } from "@/integrations/supabase/client";
import { SignatureDialog, type SignatureInput } from "@/components/SignatureDialog";
import { AVISO_FORA_DO_PRAZO, COR_AVISO, COR_VALIDADO } from "@/lib/prazos";

// Cores fixas usadas no JSX (mesmos valores do relatorioPublico).
const PENDING_SIGNATURE_COLOR = COR_AVISO;
const VALIDATED_COLOR = COR_VALIDADO;

// Início da semana corrente (segunda-feira, meia-noite local) — usado para a
// obrigatoriedade semanal de confirmação de recebimento do cronograma.
const startOfWeekMonday = (date: Date): Date => {
  const base = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const day = base.getDay(); // 0=Dom … 6=Sáb
  const diff = day === 0 ? -6 : 1 - day; // volta para segunda-feira
  base.setDate(base.getDate() + diff);
  return base;
};

import {
  FIXED_STATUS,
  dashboardData,
  fixedStatusForTask,
  isLateWarning,
  isPendingSignature,
  isSignatureDismissed,
  type Filter,
  type ModuleView,
  type PhaseView,
  type ProgressState,
  type PublicItem,
  type PublicPhase,
  type PublicModule,
  type PublicScheduleData,
  type ScheduleSignature,
} from "@/lib/relatorioPublico";

const dateOnly = (value?: string | null) => {
  if (!value) return null;
  const date = parseISO(value.length === 10 ? `${value}T12:00:00` : value);
  return isValid(date) ? date : null;
};

const formattedDate = (value?: string | null) => {
  const date = dateOnly(value);
  return date ? format(date, "d MMM yyyy", { locale: ptBR }) : null;
};

const formattedTimestamp = (value?: string | null) => {
  const date = dateOnly(value);
  return date ? format(date, "d 'de' MMMM 'de' yyyy · HH:mm", { locale: ptBR }) : "Sem informação";
};

const minDate = (values: Array<string | null | undefined>) => {
  const dates = values.filter((value): value is string => Boolean(value)).sort();
  return dates[0] ?? null;
};

const maxDate = (values: Array<string | null | undefined>) => {
  const dates = values.filter((value): value is string => Boolean(value)).sort();
  return dates[dates.length - 1] ?? null;
};


const signatureKindLabel = (kind: ScheduleSignature["kind"]): string => {
  switch (kind) {
    case "receipt": return "Recebimento";
    case "item": return "Etapa validada";
    case "module": return "Módulo validado";
    case "cancellation": return "Cancelamento";
  }
};

function StatusBadge({ state, label }: { state: ProgressState; label?: string }) {
  // "Validado" usa o verde de assinatura; "Concluído" usa o azul de concluído.
  const style = state === "validated"
    ? { label: "Validado", color: VALIDATED_COLOR, foreground: "#022C15" }
    : FIXED_STATUS[state];
  return (
    <span
      className="inline-flex shrink-0 items-center rounded-full px-2.5 py-1 text-xs font-semibold leading-none"
      style={{ backgroundColor: style.color, color: style.foreground }}
    >
      {label ?? style.label}
    </span>
  );
}

/** Aviso discreto em âmbar: etapa "Em andamento" que passou da data prevista. */
function ForaDoPrazoHint({ className = "", compact = false }: { className?: string; compact?: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium leading-4 ${className}`}
      style={{ backgroundColor: `${COR_AVISO}1F`, color: COR_AVISO, border: `1px solid ${COR_AVISO}66` }}
      title="A tarefa está em andamento e passou da data prevista — segue em execução."
    >
      <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      {compact ? "Fora do prazo" : AVISO_FORA_DO_PRAZO}
    </span>
  );
}

function ProgressBar({ percent, state, thick = false }: { percent: number; state: ProgressState; thick?: boolean }) {
  const safePercent = Math.min(100, Math.max(0, percent));
  const color = state === "validated" ? VALIDATED_COLOR : FIXED_STATUS[state].color;
  return (
    <div
      className={`w-full overflow-hidden rounded-full bg-muted ${thick ? "h-3.5 sm:h-4" : "h-2"}`}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={safePercent}
      aria-label={`Progresso: ${safePercent}%`}
    >
      <div
        className="h-full rounded-full transition-[width] duration-500"
        style={{ width: `${safePercent}%`, backgroundColor: color }}
      />
    </div>
  );
}

function MetricCard({
  icon: Icon,
  label,
  value,
  note,
  valueBadge,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
  note?: string;
  valueBadge?: { state: ProgressState; label: string };
}) {
  return (
    <div className="min-w-0 rounded-2xl border border-border bg-card p-4 sm:p-5">
      <div className="flex items-center gap-2 text-muted-foreground">
        <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
        <p className="text-xs font-medium leading-4">{label}</p>
      </div>
      <div className="mt-3 min-h-8">
        {valueBadge ? (
          <StatusBadge state={valueBadge.state} label={valueBadge.label} />
        ) : (
          <p className="truncate text-xl font-bold leading-7 text-card-foreground sm:text-2xl" title={value}>{value}</p>
        )}
      </div>
      {note && <p className="mt-1 text-xs leading-4 text-muted-foreground">{note}</p>}
    </div>
  );
}

type AlertInfo = { tone: "overdue" | "warning" | "attention"; text: string };

function phaseAlertInfo(phase: PhaseView): AlertInfo | null {
  if (phase.overdueItems > 0) {
    return {
      tone: "overdue",
      text: phase.overdueItems === 1 ? "1 tarefa atrasada" : `${phase.overdueItems} tarefas atrasadas`,
    };
  }
  if (phase.state === "overdue") return { tone: "overdue", text: "Fase atrasada" };
  if (phase.warningItems > 0) {
    return {
      tone: "warning",
      text: phase.warningItems === 1
        ? `1 tarefa em andamento ${AVISO_FORA_DO_PRAZO.toLowerCase()}`
        : `${phase.warningItems} tarefas em andamento ${AVISO_FORA_DO_PRAZO.toLowerCase()}`,
    };
  }
  if (phase.attentionItems > 0) {
    return {
      tone: "attention",
      text: phase.attentionItems === 1 ? "1 tarefa precisa de atenção" : `${phase.attentionItems} tarefas precisam de atenção`,
    };
  }
  return null;
}

function moduleAlertInfo(module: ModuleView): AlertInfo | null {
  if (module.overdueItems > 0) {
    return {
      tone: "overdue",
      text: module.overdueItems === 1 ? "1 tarefa atrasada" : `${module.overdueItems} tarefas atrasadas`,
    };
  }
  const overduePhases = module.phases.filter((phase) => phase.state === "overdue").length;
  if (overduePhases > 0) {
    return { tone: "overdue", text: overduePhases === 1 ? "1 fase atrasada" : `${overduePhases} fases atrasadas` };
  }
  if (module.deadlineOverdue || module.state === "overdue") {
    return { tone: "overdue", text: "Previsão de término ultrapassada" };
  }
  if (module.warningItems > 0) {
    return {
      tone: "warning",
      text: module.warningItems === 1
        ? `1 tarefa em andamento ${AVISO_FORA_DO_PRAZO.toLowerCase()}`
        : `${module.warningItems} tarefas em andamento ${AVISO_FORA_DO_PRAZO.toLowerCase()}`,
    };
  }
  if (module.attentionItems > 0) {
    return {
      tone: "attention",
      text: module.attentionItems === 1 ? "1 tarefa precisa de atenção" : `${module.attentionItems} tarefas precisam de atenção`,
    };
  }
  return null;
}

function dateRangeLabel(start: string | null, end: string | null) {
  const first = formattedDate(start);
  const last = formattedDate(end);
  if (!first && !last) return "Datas a definir";
  if (first && last) return `${first} — ${last}`;
  if (first) return `Início ${first}`;
  return `Previsão ${last}`;
}

type SignTarget =
  | { kind: "receipt" }
  | { kind: "item"; id: string }
  | { kind: "module"; id: string }
  | { kind: "phase"; ids: string[]; phaseId: string }
  | { kind: "cancel-item"; id: string }
  | { kind: "cancel-module"; id: string };

async function getClientIp(): Promise<string> {
  try {
    const ctrl = new AbortController();
    const t = window.setTimeout(() => ctrl.abort(), 2500);
    const res = await fetch("https://api.ipify.org?format=text", { signal: ctrl.signal });
    window.clearTimeout(t);
    if (res.ok) return (await res.text()).trim();
  } catch {
    /* sem rede ou bloqueado — segue com IP vazio (audit best-effort) */
  }
  return "";
}

function ValidatedSeal({ at, by }: { at?: string | null; by?: string | null }) {
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-semibold leading-4"
      style={{ backgroundColor: VALIDATED_COLOR, color: "#022C15" }}
    >
      <BadgeCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>
        Validado{by ? ` por ${by}` : ""}
        {at ? ` · ${formattedDate(at)}` : ""}
      </span>
    </span>
  );
}

function CancelledSeal({ at, by }: { at?: string | null; by?: string | null }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-md bg-muted px-2 py-1 text-xs font-semibold leading-4 text-muted-foreground">
      <Ban className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>
        Cancelado{by ? ` por ${by}` : ""}
        {at ? ` · ${formattedDate(at)}` : ""}
      </span>
    </span>
  );
}

function PendingSeal() {
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-semibold leading-4"
      style={{ backgroundColor: PENDING_SIGNATURE_COLOR, color: "#1C1917" }}
    >
      <Stamp className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      Pendente de assinatura
    </span>
  );
}

function TaskRow({
  item,
  today,
  onSign,
  onCancel,
}: {
  item: PublicItem;
  today: string;
  onSign: (item: PublicItem) => void;
  onCancel: (item: PublicItem) => void;
}) {
  const state = fixedStatusForTask(item, today);
  const iconColor = state === "validated" ? VALIDATED_COLOR : FIXED_STATUS[state].color;
  const Icon = state === "completed" || state === "validated" ? CheckCircle2 : state === "in_progress" ? Clock3 : state === "not_started" ? Circle : AlertTriangle;
  const emAndamentoAtrasada = isLateWarning(item, today);
  const statusLabel = state === "completed"
    ? "Concluída"
    : state === "validated"
      ? "Validado"
      : state === "overdue"
        ? "Atrasado"
        : state === "attention"
          ? "Precisa de atenção"
          : state === "in_progress"
            ? "Em andamento"
            : item.status === "rescheduled"
              ? "Reprogramada"
              : "Não iniciada";
  const dateLabel = item.done_date
    ? `Concluída em ${formattedDate(item.done_date)}`
    : item.planned_date
      ? `Prevista para ${formattedDate(item.planned_date)}`
      : "Data a definir";
  const delayReason = (state === "overdue" || emAndamentoAtrasada) && item.delay_reason?.trim()
    ? item.delay_reason.trim()
    : null;
  const delayReasonLabel = state === "overdue" ? "Motivo do atraso:" : "Observação:";
  const pending = isPendingSignature(item);
  const dismissed = isSignatureDismissed(item);
  const cancelled = Boolean(item.cancelled_at);
  const validated = item.status === "validated";
  // Observação geral da tarefa (campo "Observações" do cronograma), exibida
  // logo abaixo do nome — separada do motivo do atraso (delay_reason).
  const observacao = item.notes?.trim() || null;

  return (
    <li className="flex items-start gap-3 py-3 first:pt-4 last:pb-1">
      <Icon className="mt-0.5 h-4 w-4 shrink-0" style={{ color: iconColor }} aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="break-words text-sm font-medium leading-5 text-card-foreground">{item.title}</p>
        {observacao && (
          <p className="mt-1 whitespace-pre-line break-words text-xs leading-5 text-muted-foreground">
            <span className="font-semibold text-foreground">Observação:</span> {observacao}
          </p>
        )}
        {delayReason && (
          <p
            className={`mt-2 inline-block max-w-full break-words rounded-md px-2.5 py-1.5 text-sm leading-5 ${state === "overdue" ? "text-white" : ""}`}
            style={state === "overdue" ? { backgroundColor: "#DC2626" } : { backgroundColor: `${COR_AVISO}1F`, color: COR_AVISO, border: `1px solid ${COR_AVISO}66` }}
          >
            <span className="font-semibold">{delayReasonLabel}</span> {delayReason}
          </p>
        )}
        <p className="mt-1 text-xs leading-4 text-muted-foreground">{dateLabel}</p>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {emAndamentoAtrasada && <ForaDoPrazoHint />}
          {validated && <ValidatedSeal at={item.validated_at} by={item.validated_by} />}
          {cancelled && !validated && <CancelledSeal at={item.cancelled_at} by={item.cancelled_by} />}
          {pending && <PendingSeal />}
          {dismissed && (
            <span className="text-xs leading-4 text-muted-foreground">
              Pendência de assinatura dispensada
            </span>
          )}
          {!cancelled && !validated && (pending || dismissed) && (
            <button
              type="button"
              onClick={() => onSign(item)}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#D97706] px-2 py-1 text-xs font-semibold leading-4 text-[#D97706] transition-colors hover:bg-[#D97706] hover:text-white"
            >
              <Stamp className="h-3.5 w-3.5" aria-hidden="true" /> Assinar
            </button>
          )}
          {!cancelled && !validated && !pending && item.status !== "done" && (
            <button
              type="button"
              onClick={() => onCancel(item)}
              className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium leading-4 text-muted-foreground transition-colors hover:text-[#DC2626]"
            >
              <Ban className="h-3.5 w-3.5" aria-hidden="true" /> Cancelar
            </button>
          )}
        </div>
      </div>
      <StatusBadge state={state} label={statusLabel} />
    </li>
  );
}

function PhaseCard({
  phase,
  number,
  today,
  onSign,
  onCancel,
  onSignPhase,
}: {
  phase: PhaseView;
  number: number;
  today: string;
  onSign: (item: PublicItem) => void;
  onCancel: (item: PublicItem) => void;
  onSignPhase: (phase: PhaseView) => void;
}) {
  const alerta = phaseAlertInfo(phase);
  const alertColor = alerta?.tone === "warning" ? COR_AVISO : alerta?.tone === "attention" ? COR_AVISO : FIXED_STATUS.overdue.color;
  const pendingItems = phase.items.filter((item) => isPendingSignature(item) || isSignatureDismissed(item));
  const itemsEmAndamento = phase.items.filter((item) => item.status === "in_progress" && !item.cancelled_at).length;
  return (
    <AccordionItem value={phase.id} className="overflow-hidden rounded-xl border border-border bg-background">
      <AccordionTrigger className="gap-3 px-3 py-4 text-left hover:no-underline sm:px-4 [&>svg]:h-4 [&>svg]:w-4">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Fase {String(number).padStart(2, "0")}</p>
              <h4 className="mt-1 break-words text-sm font-semibold leading-5 text-foreground">{phase.title}</h4>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold tabular-nums text-foreground">{phase.percent}%</span>
              <StatusBadge state={phase.state} />
            </div>
          </div>
          <div className="mt-3 flex items-center gap-3">
            <ProgressBar percent={phase.percent} state={phase.state} />
            <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{phase.done}/{phase.total}</span>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs leading-4 text-muted-foreground">
            <span className="inline-flex items-center gap-1.5"><CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />{dateRangeLabel(phase.startDate, phase.endDate)}</span>
            {itemsEmAndamento > 0 && phase.state !== "overdue" && (
              <span className="inline-flex items-center gap-1.5 font-semibold" style={{ color: FIXED_STATUS.in_progress.color }}>
                <Clock3 className="h-3.5 w-3.5" aria-hidden="true" />
                {itemsEmAndamento === 1 ? "1 tarefa em andamento" : `${itemsEmAndamento} tarefas em andamento`}
              </span>
            )}
            {alerta && (
              <span className="inline-flex items-center gap-1.5 font-semibold" style={{ color: alertColor }}>
                <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />{alerta.text}
              </span>
            )}
          </div>
          {pendingItems.length > 0 && (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {pendingItems.some((item) => isPendingSignature(item)) && <PendingSeal />}
              <button
                type="button"
                onClick={() => onSignPhase(phase)}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#D97706] px-2 py-1 text-xs font-semibold leading-4 text-[#D97706] transition-colors hover:bg-[#D97706] hover:text-white"
              >
                <Stamp className="h-3.5 w-3.5" aria-hidden="true" /> Assinar etapa
              </button>
            </div>
          )}
        </div>
      </AccordionTrigger>
      <AccordionContent className="px-3 pb-4 pt-0 sm:px-4">
        <ul className="divide-y divide-border border-t border-border" aria-label={`Tarefas da fase ${phase.title}`}>
          {phase.items.map((item) => <TaskRow key={item.id} item={item} today={today} onSign={onSign} onCancel={onCancel} />)}
        </ul>
      </AccordionContent>
    </AccordionItem>
  );
}

function ModuleCard({
  module,
  index,
  today,
  onSignModule,
  onCancelModule,
  onSignItem,
  onCancelItem,
  onSignPhase,
}: {
  module: ModuleView;
  index: number;
  today: string;
  onSignModule: (module: ModuleView) => void;
  onCancelModule: (module: ModuleView) => void;
  onSignItem: (item: PublicItem) => void;
  onCancelItem: (item: PublicItem) => void;
  onSignPhase: (phase: PhaseView) => void;
}) {
  const alerta = moduleAlertInfo(module);
  const alertColor = alerta?.tone === "overdue" ? FIXED_STATUS.overdue.color : COR_AVISO;
  // "Plano de implantação" / "Outras etapas" são agrupamentos sintéticos do
  // relatório, não módulos cadastrados: não têm assinatura nem dispensa.
  const moduloSintetico = module.id === "plano-de-implantacao" || module.id === "outras-etapas";
  const pending =
    !moduloSintetico &&
    module.state === "completed" &&
    !module.validated_at &&
    !module.cancelled_at &&
    !module.signature_dismissed_at;
  const dismissed =
    !moduloSintetico &&
    module.state === "completed" &&
    !module.validated_at &&
    !module.cancelled_at &&
    Boolean(module.signature_dismissed_at);
  const cancelled = Boolean(module.cancelled_at);
  const validated = Boolean(module.validated_at);
  return (
    <AccordionItem value={module.id} className="overflow-hidden rounded-2xl border border-border bg-card">
      <AccordionTrigger className="gap-3 px-4 py-5 text-left hover:no-underline sm:px-6 sm:py-6 [&>svg]:h-4 [&>svg]:w-4">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">Módulo {String(index + 1).padStart(2, "0")}</p>
              <h3 className="mt-1 break-words text-lg font-bold leading-6 text-card-foreground sm:text-xl">{module.title}</h3>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xl font-bold tabular-nums leading-none text-card-foreground">{module.percent}%</span>
              <StatusBadge state={module.state} />
            </div>
          </div>

          <div className="mt-4 flex items-center gap-3">
            <ProgressBar percent={module.percent} state={module.state} />
            <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{module.done}/{module.total}</span>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs leading-4 text-muted-foreground">
            <span className="inline-flex items-center gap-1.5"><CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />Início: {formattedDate(module.startDate) ?? "a definir"}</span>
            <span className="inline-flex items-center gap-1.5"><CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />Previsão: {formattedDate(module.endDate) ?? "a definir"}</span>
          </div>

          {alerta && (
            <p
              className="mt-3 inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-semibold leading-4"
              style={alerta.tone === "overdue"
                ? { backgroundColor: FIXED_STATUS.overdue.color, color: FIXED_STATUS.overdue.foreground }
                : { backgroundColor: `${COR_AVISO}1F`, color: COR_AVISO, border: `1px solid ${COR_AVISO}66` }}
            >
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />{alerta.text}
            </p>
          )}

          {module.delay_reason?.trim() && (
            <p className="mt-3 rounded-lg border border-[#DC2626]/30 bg-[#DC2626]/5 px-3 py-2 text-xs leading-5 text-foreground">
              <span className="font-semibold" style={{ color: FIXED_STATUS.overdue.color }}>Motivo do atraso do módulo:</span>{" "}
              {module.delay_reason.trim()}
            </p>
          )}

          {(validated || cancelled || pending || dismissed) && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {validated && <ValidatedSeal at={module.validated_at} by={module.validated_by} />}
              {cancelled && !validated && <CancelledSeal at={module.cancelled_at} by={module.cancelled_by} />}
              {pending && <PendingSeal />}
              {dismissed && (
                <span className="text-xs leading-4 text-muted-foreground">
                  Pendência de assinatura dispensada
                </span>
              )}
              {!cancelled && !validated && (pending || dismissed) && (
                <button
                  type="button"
                  onClick={() => onSignModule(module)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#D97706] px-2.5 py-1.5 text-xs font-semibold leading-4 text-[#D97706] transition-colors hover:bg-[#D97706] hover:text-white"
                >
                  <Stamp className="h-3.5 w-3.5" aria-hidden="true" /> Assinar módulo
                </button>
              )}
              {!cancelled && !validated && (
                <button
                  type="button"
                  onClick={() => onCancelModule(module)}
                  className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium leading-4 text-muted-foreground transition-colors hover:text-[#DC2626]"
                >
                  <Ban className="h-3.5 w-3.5" aria-hidden="true" /> Cancelar módulo
                </button>
              )}
            </div>
          )}
        </div>
      </AccordionTrigger>
      <AccordionContent className="border-t border-border px-4 pt-4 sm:px-6 sm:pt-5">
        {module.actualEndDate && module.state === "completed" && (
          <p className="mb-4 inline-flex items-center gap-2 text-xs font-medium text-muted-foreground">
            <CheckCircle2 className="h-4 w-4" style={{ color: FIXED_STATUS.completed.color }} aria-hidden="true" />
            Concluído em {formattedDate(module.actualEndDate)}
          </p>
        )}
        {module.phases.length > 0 ? (
          <Accordion type="multiple" className="space-y-3">
            {module.phases.map((phase, phaseIndex) => (
              <PhaseCard
                key={phase.id}
                phase={phase}
                number={phaseIndex + 1}
                today={today}
                onSign={onSignItem}
                onCancel={onCancelItem}
                onSignPhase={onSignPhase}
              />
            ))}
          </Accordion>
        ) : (
          <p className="rounded-xl border border-dashed border-border px-4 py-5 text-sm leading-5 text-muted-foreground">
            Não há tarefas para acompanhar neste módulo.
          </p>
        )}
      </AccordionContent>
    </AccordionItem>
  );
}

function PublicLoading() {
  return (
    <div className="grid min-h-screen place-items-center bg-background px-5 text-foreground">
      <div className="text-center">
        <Loader2 className="mx-auto h-6 w-6 animate-spin text-muted-foreground" aria-hidden="true" />
        <p className="mt-3 text-sm text-muted-foreground">Abrindo seu acompanhamento…</p>
      </div>
    </div>
  );
}

function PublicUnavailable() {
  return (
    <div className="grid min-h-screen place-items-center bg-background px-5 text-foreground">
      <div className="max-w-sm text-center">
        <img src={logoAsset.url} alt="Use Sistemas" className="mx-auto h-10 w-auto" />
        <h1 className="mt-6 text-xl font-bold leading-7">Não foi possível abrir este acompanhamento</h1>
        <p className="mt-2 text-sm leading-5 text-muted-foreground">Confira se o link está correto ou peça um novo link à pessoa que acompanha sua implantação.</p>
      </div>
    </div>
  );
}

function TabButton({
  active,
  onClick,
  children,
  id,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
  id?: string;
}) {
  return (
    <button
      type="button"
      id={id}
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={`inline-flex min-h-9 items-center rounded-full px-4 py-1.5 text-xs font-semibold leading-4 transition-colors ${active ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground"}`}
    >
      {children}
    </button>
  );
}

function ReceiptPanel({
  signatures,
  signedThisWeek,
  clientName,
  scheduleTitle,
  startDate,
  onSign,
}: {
  signatures: ScheduleSignature[];
  signedThisWeek: boolean;
  clientName: string;
  scheduleTitle?: string | null;
  startDate?: string | null;
  onSign: () => void;
}) {
  if (!signedThisWeek) {
    return (
      <section
        className="flex flex-wrap items-center gap-3 rounded-2xl border border-[#2563EB]/25 bg-[#2563EB]/[0.06] px-4 py-3.5 sm:px-5"
        aria-live="polite"
      >
        <FileSignature className="h-5 w-5 shrink-0 text-[#2563EB]" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium leading-5 text-card-foreground">
            Confirme o recebimento semanal do cronograma
          </p>
          <p className="text-xs leading-4 text-muted-foreground">
            O recebimento deve ser confirmado uma vez por semana. Várias pessoas podem assinar.
          </p>
        </div>
        <button
          type="button"
          onClick={onSign}
          className="inline-flex shrink-0 items-center gap-2 rounded-md bg-[#2563EB] px-3.5 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#1D4ED8]"
        >
          <FileSignature className="h-4 w-4" /> Receber cronograma
        </button>
      </section>
    );
  }

  const last = signatures[0];
  return (
    <section className="flex flex-wrap items-center gap-2 rounded-2xl border border-border bg-card px-4 py-3 text-sm" aria-live="polite">
      <CheckCircle2 className="h-4 w-4 shrink-0 text-[#16A34A]" aria-hidden="true" />
      <span className="font-medium text-card-foreground">
        Recebimento confirmado{last?.signer_name ? ` por ${last.signer_name}` : ""}
        {last?.signed_at ? ` em ${formattedDate(last.signed_at)}` : ""}
      </span>
      <button
        type="button"
        onClick={onSign}
        className="ml-auto inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-muted-foreground transition-colors hover:text-[#2563EB]"
      >
        <FileSignature className="h-3.5 w-3.5" aria-hidden="true" /> Adicionar assinatura
      </button>
    </section>
  );
}

function SignaturesTab({
  signatures,
  clientName,
  scheduleTitle,
  startDate,
  onOpen,
  onPrintAll,
}: {
  signatures: ScheduleSignature[];
  clientName: string;
  scheduleTitle?: string | null;
  startDate?: string | null;
  onOpen: (signature: ScheduleSignature) => void;
  onPrintAll: () => void;
}) {
  const counts = {
    receipt: signatures.filter((s) => s.kind === "receipt").length,
    item: signatures.filter((s) => s.kind === "item").length,
    module: signatures.filter((s) => s.kind === "module").length,
    cancellation: signatures.filter((s) => s.kind === "cancellation").length,
  };

  if (signatures.length === 0) {
    return (
      <section className="rounded-2xl border border-dashed border-border bg-card px-6 py-12 text-center">
        <Stamp className="mx-auto h-8 w-8 text-muted-foreground" aria-hidden="true" />
        <p className="mt-3 text-sm font-semibold text-card-foreground">Nenhuma assinatura registrada ainda</p>
        <p className="mx-auto mt-1 max-w-md text-xs leading-5 text-muted-foreground">
          As assinaturas de recebimento, validação de etapas/módulos e cancelamentos aparecerão aqui para
          validação e impressão de tudo o que foi assinado neste cronograma.
        </p>
      </section>
    );
  }

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg font-bold leading-7 text-card-foreground">Assinaturas</h2>
          <p className="text-xs leading-4 text-muted-foreground">
            {counts.receipt} recebimentos · {counts.item} etapas · {counts.module} módulos · {counts.cancellation} cancelamentos
          </p>
        </div>
        <button
          type="button"
          onClick={onPrintAll}
          className="inline-flex shrink-0 items-center gap-2 rounded-md border border-border px-3 py-2 text-sm font-medium text-foreground transition-colors hover:bg-muted"
        >
          <Printer className="h-4 w-4" aria-hidden="true" /> Imprimir todas
        </button>
      </div>

      <ul className="grid gap-3 sm:grid-cols-2">
        {signatures.map((s) => (
          <li key={s.id}>
            <button
              type="button"
              onClick={() => onOpen(s)}
              className="group flex w-full flex-col gap-3 rounded-2xl border border-border bg-card p-4 text-left transition-colors hover:border-[#2563EB]/40"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center rounded-full bg-muted px-2 py-0.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {signatureKindLabel(s.kind)}
                </span>
                <span className="text-xs text-muted-foreground">{s.signed_at ? formattedDate(s.signed_at) : ""}</span>
              </div>
              <div className="flex h-20 items-end justify-center rounded-lg border border-dashed border-border bg-[#FBFBF9] px-3 pb-2">
                {s.signature ? (
                  <img src={s.signature} alt={`Assinatura de ${s.signer_name ?? "pessoa autorizada"}`} className="max-h-16 max-w-full object-contain" />
                ) : (
                  <span className="pb-1 text-xs text-muted-foreground">Sem imagem</span>
                )}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Referente a</p>
                <p className="truncate text-sm font-semibold leading-5 text-card-foreground" title={s.ref_label ?? "Cronograma"}>{s.ref_label ?? "Cronograma"}</p>
                <p className="mt-1 truncate text-xs leading-4 text-muted-foreground">
                  {s.signer_name ?? "Pessoa autorizada"}{s.signer_email ? ` · ${s.signer_email}` : ""}
                </p>
              </div>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function SignaturesDocument({
  signatures,
  clientName,
  scheduleTitle,
  startDate,
}: {
  signatures: ScheduleSignature[];
  clientName: string;
  scheduleTitle?: string | null;
  startDate?: string | null;
}) {
  return (
    <div className="print-area">
      <article className="sig-doc mx-auto max-w-[210mm] bg-white p-0 text-neutral-900" style={{ fontFamily: "Georgia, 'Times New Roman', serif" }}>
        <header className="flex items-start justify-between gap-4 border-b-2 border-neutral-900 pb-4">
          <img src={logoAsset.url} alt="Use Sistemas" className="h-12 w-auto object-contain" />
          <div className="text-right text-xs uppercase tracking-[0.2em] text-neutral-500">
            <p>Registro de assinaturas</p>
            <p className="mt-1">Cronograma de implantação</p>
          </div>
        </header>

        <h1 className="mt-5 text-center text-xl font-bold uppercase leading-tight">Assinaturas do cronograma</h1>
        <p className="mt-1 text-center text-xs italic text-neutral-600">validação de todas as assinaturas feitas neste cronograma</p>

        <section className="mt-5">
          <dl className="grid gap-x-8 gap-y-2 border-y border-neutral-300 py-3 sm:grid-cols-2">
            <SigField label="Cliente" value={clientName} />
            <SigField label="Cronograma" value={scheduleTitle || clientName} />
            <SigField label="Início" value={formattedDate(startDate) ?? "a definir"} />
            <SigField label="Emitido em" value={formattedTimestamp(new Date().toISOString())} />
          </dl>
        </section>

        <ul className="mt-5 grid grid-cols-2 gap-3">
          {signatures.map((s) => (
            <li key={s.id} className="sig-card rounded border border-neutral-300 p-3">
              <div className="flex h-16 items-end justify-center border-b border-neutral-700 pb-1">
                {s.signature && (
                  <img src={s.signature} alt={`Assinatura de ${s.signer_name ?? "pessoa autorizada"}`} className="max-h-16 max-w-full object-contain" />
                )}
              </div>
              <p className="mt-1 break-words text-center text-xs font-semibold">{s.signer_name ?? "Pessoa autorizada"}</p>
              <p className="break-words text-center text-xs text-neutral-500">{s.signer_email || "Assinatura registrada eletronicamente"}</p>
              <p className="mt-1 text-center text-xs text-neutral-700">{signatureKindLabel(s.kind)} · {s.ref_label ?? "Cronograma"}</p>
              <p className="text-center text-xs text-neutral-500">{s.signed_at ? formattedTimestamp(s.signed_at) : ""}</p>
            </li>
          ))}
        </ul>
      </article>
    </div>
  );
}

function SingleSignatureDocument({
  signature,
  clientName,
  scheduleTitle,
  startDate,
}: {
  signature: ScheduleSignature;
  clientName: string;
  scheduleTitle?: string | null;
  startDate?: string | null;
}) {
  return (
    <div className="print-area">
      <article className="sig-doc mx-auto max-w-[210mm] bg-white p-0 text-neutral-900" style={{ fontFamily: "Georgia, 'Times New Roman', serif" }}>
        <header className="flex items-start justify-between gap-4 border-b-2 border-neutral-900 pb-4">
          <img src={logoAsset.url} alt="Use Sistemas" className="h-12 w-auto object-contain" />
          <div className="text-right text-xs uppercase tracking-[0.2em] text-neutral-500">
            <p>Comprovante de assinatura</p>
            <p className="mt-1">Cronograma de implantação</p>
          </div>
        </header>

        <h1 className="mt-5 text-center text-xl font-bold uppercase leading-tight">Assinatura — {signatureKindLabel(signature.kind)}</h1>
        <p className="mt-1 text-center text-xs italic text-neutral-600">{signature.ref_label ?? "Cronograma"}</p>

        <section className="mt-5">
          <dl className="grid gap-x-8 gap-y-2 border-y border-neutral-300 py-3 sm:grid-cols-2">
            <SigField label="Cliente" value={clientName} />
            <SigField label="Cronograma" value={scheduleTitle || clientName} />
            <SigField label="Início" value={formattedDate(startDate) ?? "a definir"} />
            <SigField label="Referente a" value={signature.ref_label ?? "Cronograma"} />
            <SigField label="Tipo" value={signatureKindLabel(signature.kind)} />
            <SigField label="Emitido em" value={formattedTimestamp(new Date().toISOString())} />
          </dl>
        </section>

        <div className="mt-5 rounded border border-neutral-300 p-4">
          <div className="flex min-h-40 items-end justify-center">
            {signature.signature ? (
              <img src={signature.signature} alt={`Assinatura de ${signature.signer_name ?? "pessoa autorizada"}`} className="max-h-36 max-w-full object-contain" />
            ) : (
              <span className="pb-2 text-sm text-neutral-500">Sem imagem registrada</span>
            )}
          </div>
          <p className="mt-2 border-t border-neutral-700 pt-1 text-center text-xs text-neutral-600">
            Assinado por {signature.signer_name ?? "pessoa autorizada"}{signature.signer_email ? ` (${signature.signer_email})` : ""}
            {signature.signed_at ? ` em ${formattedTimestamp(signature.signed_at)}` : ""}
          </p>
        </div>
      </article>
    </div>
  );
}

function SignatureDetailModal({
  signature,
  clientName,
  scheduleTitle,
  startDate,
  onClose,
  onPrint,
}: {
  signature: ScheduleSignature;
  clientName: string;
  scheduleTitle?: string | null;
  startDate?: string | null;
  onClose: () => void;
  onPrint: () => void;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        className="flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl bg-card text-card-foreground shadow-2xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
          <div className="min-w-0">
            <span className="inline-flex items-center rounded-full bg-muted px-2 py-0.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {signatureKindLabel(signature.kind)}
            </span>
            <h2 className="mt-1 truncate text-base font-semibold" title={signature.ref_label ?? "Cronograma"}>{signature.ref_label ?? "Cronograma"}</h2>
          </div>
          <Button type="button" variant="ghost" size="icon" onClick={onClose} aria-label="Fechar">
            <X className="h-4 w-4" />
          </Button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          <div className="rounded-xl border border-border bg-[#FBFBF9] p-4">
            <p className="text-xs uppercase tracking-wide text-muted-foreground">Assinatura</p>
            <div className="mt-2 flex min-h-32 items-end justify-center">
              {signature.signature ? (
                <img src={signature.signature} alt={`Assinatura de ${signature.signer_name ?? "pessoa autorizada"}`} className="max-h-32 max-w-full object-contain" />
              ) : (
                <span className="text-sm text-muted-foreground">Sem imagem registrada</span>
              )}
            </div>
            <p className="mt-2 border-t border-neutral-700 pt-1 text-center text-xs text-neutral-600">
              Assinado por {signature.signer_name ?? "pessoa autorizada"}
            </p>
          </div>

          <dl className="mt-4 space-y-2.5 text-sm">
            <div>
              <dt className="text-xs text-muted-foreground">Sobre o que é</dt>
              <dd className="font-medium">{signature.ref_label ?? "Cronograma"}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Tipo de assinatura</dt>
              <dd className="font-medium">{signatureKindLabel(signature.kind)}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Assinado por</dt>
              <dd className="font-medium">{signature.signer_name ?? "—"}{signature.signer_email ? ` (${signature.signer_email})` : ""}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Data e hora</dt>
              <dd className="font-medium">{signature.signed_at ? formattedTimestamp(signature.signed_at) : "—"}</dd>
            </div>
          </dl>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-border px-5 py-3">
          <Button type="button" variant="ghost" onClick={onClose}>Fechar</Button>
          <Button type="button" onClick={onPrint}>
            <Printer className="h-4 w-4" /> Imprimir esta assinatura
          </Button>
        </div>
      </div>
    </div>
  );
}

function SigField({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs uppercase tracking-[0.16em] text-neutral-500">{label}</dt>
      <dd className="mt-0.5 break-words text-[12px] font-semibold leading-snug sm:text-[13px]">{value}</dd>
    </div>
  );
}

export default function SchedulePublic() {
  const { token } = useParams();
  const [data, setData] = useState<PublicScheduleData | null>(null);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<Filter>("all");
  const [expandedModules, setExpandedModules] = useState<string[]>([]);
  const [dialog, setDialog] = useState<SignTarget | null>(null);
  const [tab, setTab] = useState<"overview" | "signatures">("overview");
  const [detailSignature, setDetailSignature] = useState<ScheduleSignature | null>(null);
  const [printMode, setPrintMode] = useState<"none" | "all" | "single">("none");

  const triggerPrint = (mode: "all" | "single") => setPrintMode(mode);

  useEffect(() => {
    if (printMode === "none") return;
    const t = window.setTimeout(() => {
      window.print();
      setPrintMode("none");
    }, 80);
    return () => window.clearTimeout(t);
  }, [printMode]);

  const reload = useCallback(async () => {
    if (!token) return;
    const { data: response, error } = await supabase.rpc("get_schedule_by_token", { _token: token });
    const result = response as unknown as PublicScheduleData | null;
    if (error || !result?.schedule) return;
    setData(result);
  }, [token]);

  useEffect(() => {
    if (!token) {
      setLoading(false);
      return;
    }
    setLoading(true);
    void reload().finally(() => setLoading(false));
    const intervalId = window.setInterval(() => { void reload(); }, 60_000);
    const onVisible = () => {
      if (document.visibilityState === "visible") void reload();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [token, reload]);

  const today = format(new Date(), "yyyy-MM-dd");
  const dashboard = useMemo(() => (data ? dashboardData(data, today) : null), [data, today]);

  // Todas as assinaturas do cronograma (mais recentes primeiro) e controle de
  // obrigatoriedade semanal de recebimento: basta 1 assinatura de recebimento
  // na semana corrente.
  const allSignatures = useMemo(() => {
    const list = data?.signatures ?? [];
    return [...list].sort((a, b) => String(b.signed_at ?? "").localeCompare(String(a.signed_at ?? "")));
  }, [data]);

  const receiptSignatures = useMemo(
    () => allSignatures.filter((s) => s.kind === "receipt"),
    [allSignatures],
  );

  const weekStart = useMemo(() => startOfWeekMonday(new Date()), []);
  const signedThisWeek = receiptSignatures.some(
    (s) => s.signed_at != null && parseISO(s.signed_at) >= weekStart,
  );

  const handleConfirm = async (input: SignatureInput): Promise<boolean> => {
    if (!token || !dialog) return false;
    const ip = await getClientIp();
    let fn: string;
    const args: Record<string, unknown> = {
      _token: token,
      _name: input.name,
      _email: input.email,
      _signature: input.signature,
      _ip: ip,
    };
    switch (dialog.kind) {
      case "receipt":
        fn = "sign_schedule_receipt";
        break;
      case "item":
        fn = "sign_schedule_item";
        args._item_id = dialog.id;
        break;
      case "module":
        fn = "sign_schedule_module";
        args._module_id = dialog.id;
        break;
      case "phase":
        // Assina todas as etapas pendentes da fase de uma vez.
        fn = "sign_schedule_item";
        break;
      case "cancel-item":
        fn = "sign_cancellation";
        args._target = "item";
        args._ref_id = dialog.id;
        break;
      case "cancel-module":
        fn = "sign_cancellation";
        args._target = "module";
        args._ref_id = dialog.id;
        break;
    }
    if (dialog.kind === "phase") {
      let ok = true;
      for (const id of dialog.ids) {
        const { error } = await supabase.rpc(fn as any, { ...args, _item_id: id } as any);
        if (error) ok = false;
      }
      if (ok) void reload();
      return ok;
    }
    const { error } = await supabase.rpc(fn as any, args as any);
    if (!error) void reload();
    return !error;
  };

  const openSignItem = (item: PublicItem) => setDialog({ kind: "item", id: item.id });
  const openCancelItem = (item: PublicItem) => setDialog({ kind: "cancel-item", id: item.id });
  const openSignPhase = (phase: PhaseView) => {
    // Inclui pendências normais e as que foram dispensadas (o fluxo de
    // assinatura não é desligado pela dispensa).
    const ids = phase.items
      .filter((i) => isPendingSignature(i) || isSignatureDismissed(i))
      .map((i) => i.id);
    if (ids.length === 0) return;
    setDialog({ kind: "phase", ids, phaseId: phase.id });
  };

  const dialogConfig = (() => {
    switch (dialog?.kind) {
      case "receipt":
        return { title: "Receber cronograma", description: "Confirme o recebimento deste cronograma de acompanhamento.", confirmLabel: "Confirmo o recebimento" };
      case "item":
        return { title: "Assinar conclusão da etapa", description: "Ao assinar, a etapa é validada como concluída.", confirmLabel: "Assinar etapa" };
      case "module": {
        const target = dashboard?.modules.find((m) => m.id === dialog.id);
        const pending = Boolean(target && target.total > target.done);
        return {
          title: "Assinar conclusão do módulo",
          description: "Ao assinar, o módulo é validado como concluído.",
          confirmLabel: "Assinar módulo",
          warning: pending
            ? "Ao assinar o módulo inteiro, você confirma a finalização de TODAS as etapas dele — inclusive as que ainda estão em andamento ou pendentes. Se quiser assinar apenas uma etapa específica, selecione-a dentro da fase e assine individualmente."
            : undefined,
        };
      }
      case "phase": {
        const target = dashboard?.phases.find((p) => p.id === dialog.phaseId);
        const pending = Boolean(target && target.total > target.done);
        return {
          title: "Assinar etapa",
          description: "Ao assinar, todas as etapas pendentes desta fase são validadas.",
          confirmLabel: "Assinar etapa",
          warning: pending
            ? "Ao assinar a fase inteira, você confirma de uma vez a finalização de todas as etapas pendentes dela. Se quiser assinar apenas uma etapa específica, selecione-a e assine individualmente."
            : undefined,
        };
      }
      case "cancel-item":
        return { title: "Cancelar etapa", description: "O cancelamento será registrado com sua assinatura.", confirmLabel: "Confirmar cancelamento", requireIdentity: true };
      case "cancel-module":
        return { title: "Cancelar módulo", description: "O cancelamento será registrado com sua assinatura.", confirmLabel: "Confirmar cancelamento", requireIdentity: true };
      default:
        return { title: "Assinar", description: undefined, confirmLabel: "Assinar" };
    }
  })();

  if (loading && !data) return <PublicLoading />;
  if (!data || !dashboard) return <PublicUnavailable />;

  const schedule = data.schedule;
  const clientName = schedule.kind === "livre"
    ? (schedule.title || schedule.client_name || "Cronograma")
    : (schedule.client_name || schedule.title || "Implantação");
  const actualCompletionDate = maxDate([
    ...(data.modules ?? []).map((module) => module.actual_end_date),
    ...dashboard.phases.flatMap((phase) => phase.items.map((item) => item.done_date)),
  ]);
  const currentPhase = dashboard.phases.find((phase) =>
    phase.items.some((item) => item.status === "in_progress"),
  ) ?? dashboard.phases.find((phase) => phase.total > 0 && phase.done < phase.total);
  const currentPhaseValue = currentPhase?.title ?? (dashboard.isComplete ? "Concluída" : "A definir");
  const currentPhaseNote = currentPhase
    ? `${currentPhase.done} de ${currentPhase.total} tarefas concluídas`
    : dashboard.isComplete ? "implantação finalizada" : "nenhuma fase em andamento";
  const forecastLabel = dashboard.isComplete
    ? actualCompletionDate ? `Concluída em ${formattedDate(actualCompletionDate)}` : "Implantação concluída"
    : formattedDate(dashboard.forecast) ?? "A definir";
  const overallProgressState: ProgressState = dashboard.isComplete
    ? "completed"
    : dashboard.verdict.tone === "completed"
      ? "in_progress"
      : dashboard.verdict.tone;
  const overallBadgeTone: ProgressState = dashboard.isComplete
    ? "completed"
    : dashboard.verdict.tone === "completed"
      ? "validated"
      : dashboard.verdict.tone;
  const overdueTaskCount = dashboard.overdueTasks.length;
  const warningTaskCount = dashboard.warningTasks.length;
  // Vermelho só para atraso crítico. Etapas "Em andamento" fora do prazo
  // aparecem no máximo como aviso informativo em âmbar.
  const bannerTone: ProgressState = overdueTaskCount > 0 ? "overdue" : warningTaskCount > 0 ? "attention" : "completed";
  const bannerMessage = overdueTaskCount > 0
    ? `Atenção: ${overdueTaskCount} ${overdueTaskCount === 1 ? "tarefa atrasada" : "tarefas atrasadas"}.`
    : warningTaskCount > 0
      ? `Aviso: ${warningTaskCount} ${warningTaskCount === 1 ? "tarefa em andamento passou" : "tarefas em andamento passaram"} da data prevista e ${warningTaskCount === 1 ? "segue" : "seguem"} em execução.`
      : "Sua implantação está correndo bem e dentro do prazo previsto.";
  const clientObservation = schedule.client_observation?.trim();

  const pendingCount = dashboard.pendingItems.length + dashboard.pendingModules.length;

  const filterCounts: Record<Filter, number> = {
    all: dashboard.modules.length,
    overdue: dashboard.modules.filter((module) => module.state === "overdue").length,
    in_progress: dashboard.modules.filter((module) => module.state === "in_progress" || module.state === "attention").length,
    completed: dashboard.modules.filter((module) => module.state === "completed").length,
  };
  const visibleModules = dashboard.modules.filter((module) => {
    if (filter === "all") return true;
    if (filter === "overdue") return module.state === "overdue";
    if (filter === "in_progress") return module.state === "in_progress" || module.state === "attention";
    return module.state === "completed";
  });

  const filterOptions: Array<{ value: Filter; label: string }> = [
    { value: "all", label: "Todos" },
    { value: "overdue", label: "Atrasados" },
    { value: "in_progress", label: "Em andamento" },
    { value: "completed", label: "Concluídos" },
  ];

  return (
    <div className="min-h-screen bg-background text-foreground">
      <style>{`
        .print-area { display: none; }
        @page { size: A4 portrait; margin: 12mm; }
        @media print {
          .screen-only { display: none !important; }
          .print-area { display: block !important; }
          html, body { background: #fff !important; }
          body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
          .sig-doc { box-shadow: none !important; margin: 0 !important; max-width: none !important; }
          .sig-card { break-inside: avoid; page-break-inside: avoid; }
        }
      `}</style>
      <SEO
        title={`${clientName} — acompanhamento da implantação`}
        description={`Acompanhe o andamento da implantação de ${clientName}.`}
        path={`/c/${token}`}
      />

      <div className="screen-only">
      <header className="border-b border-border bg-background">
        <div className="mx-auto flex max-w-6xl flex-col gap-5 px-4 py-5 sm:px-6 sm:py-7 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex min-w-0 items-center gap-4">
            <img src={logoAsset.url} alt="Use Sistemas" className="h-9 w-auto shrink-0 sm:h-11" />
            <div className="min-w-0 border-l border-border pl-4">
              <p className="text-xs font-semibold uppercase tracking-[0.17em] text-muted-foreground">Acompanhamento da implantação</p>
              <h1 className="mt-1 truncate text-xl font-bold leading-6 text-foreground sm:text-2xl">{clientName}</h1>
              <p className="mt-1 text-xs leading-4 text-muted-foreground">Início: {formattedDate(schedule.start_date) ?? "a definir"}</p>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:min-w-[410px]">
            <div className="rounded-xl border border-border bg-card px-3 py-3 sm:px-4">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Última atualização</p>
              <p className="mt-1 text-xs font-semibold leading-4 text-card-foreground sm:text-sm">{formattedTimestamp(data.last_updated ?? schedule.updated_at)}</p>
            </div>
            <div className="rounded-xl border border-border bg-card px-3 py-3 sm:px-4">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Previsão de conclusão</p>
              <p className="mt-1 text-xs font-semibold leading-4 text-card-foreground sm:text-sm">{forecastLabel}</p>
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-5 sm:space-y-8 sm:px-6 sm:py-8">
        <div className="flex flex-wrap items-center gap-2 rounded-full border border-border bg-card p-1" role="tablist" aria-label="Seções do relatório">
          <TabButton id="tab-overview" active={tab === "overview"} onClick={() => setTab("overview")}>Acompanhamento</TabButton>
          <TabButton id="tab-signatures" active={tab === "signatures"} onClick={() => setTab("signatures")}>
            Assinaturas{allSignatures.length > 0 ? ` (${allSignatures.length})` : ""}
          </TabButton>
        </div>

        <div
          id="panel-overview"
          role="tabpanel"
          aria-labelledby="tab-overview"
          hidden={tab !== "overview"}
          className="space-y-6 sm:space-y-8"
        >
            <ReceiptPanel
              signatures={receiptSignatures}
              signedThisWeek={signedThisWeek}
              clientName={clientName}
              scheduleTitle={schedule.title ?? schedule.client_name ?? undefined}
              startDate={schedule.start_date}
              onSign={() => setDialog({ kind: "receipt" })}
            />

        {pendingCount > 0 && (
          <section
            className="flex items-start gap-3 rounded-2xl px-4 py-4 sm:gap-4 sm:px-6 sm:py-5"
            style={{ backgroundColor: PENDING_SIGNATURE_COLOR, color: "#1C1917" }}
            aria-live="assertive"
          >
            <AlertTriangle className="mt-0.5 h-6 w-6 shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <p className="text-xs font-bold uppercase tracking-[0.16em]">Pendência de assinatura</p>
              <p className="mt-1 text-base font-bold leading-6 sm:text-lg sm:leading-7">
                Atenção: existem {pendingCount} {pendingCount === 1 ? "item pendente" : "itens pendentes"} de assinatura no cronograma.
              </p>
              <p className="mt-2 text-sm font-medium leading-5">
                As etapas concluídas aparecem com o selo “Pendente de assinatura” — assine para validá-las.
              </p>
            </div>
          </section>
        )}

        <section
          className="flex items-start gap-3 rounded-2xl px-4 py-4 sm:gap-4 sm:px-6 sm:py-5"
          style={{ backgroundColor: FIXED_STATUS[bannerTone].color, color: FIXED_STATUS[bannerTone].foreground }}
          aria-live="polite"
        >
          {overdueTaskCount > 0 || warningTaskCount > 0 ? (
            <AlertTriangle className="mt-0.5 h-6 w-6 shrink-0" aria-hidden="true" />
          ) : (
            <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0" aria-hidden="true" />
          )}
          <div className="min-w-0">
            <p className="text-xs font-bold uppercase tracking-[0.16em]">Situação da implantação</p>
            <p className="mt-1 text-base font-bold leading-6 sm:text-lg sm:leading-7">{bannerMessage}</p>
            {overdueTaskCount > 0 && (
              <p className="mt-2 text-sm font-medium leading-5">
                Verifique as tarefas marcadas abaixo para entender o porquê.
              </p>
            )}
            {overdueTaskCount === 0 && warningTaskCount > 0 && (
              <p className="mt-2 text-sm font-medium leading-5">
                Elas seguem “Em andamento” — o aviso âmbar nas tarefas indica a data prevista ultrapassada.
              </p>
            )}
            {clientObservation && (
              <div className="mt-3 border-t border-current/30 pt-3">
                <p className="text-xs font-bold uppercase tracking-[0.14em]">Observação geral</p>
                <p className="mt-1 whitespace-pre-line break-words text-sm leading-5">{clientObservation}</p>
              </div>
            )}
          </div>
        </section>

        <section aria-labelledby="progress-title" className="grid gap-4 lg:grid-cols-[1.05fr_1.95fr]">
          <div className="rounded-2xl border border-border bg-card p-5 sm:p-7">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p id="progress-title" className="text-sm font-semibold text-muted-foreground">Progresso geral</p>
              <StatusBadge
                state={overallBadgeTone}
                label={dashboard.isComplete ? "Concluída" : dashboard.verdict.tone === "completed" ? "Tudo em dia" : FIXED_STATUS[dashboard.verdict.tone].label}
              />
            </div>
            <div className="mt-4 flex items-end gap-3">
              <p className="text-6xl font-bold leading-none tracking-tight text-card-foreground sm:text-7xl">{dashboard.overallPercent}<span className="text-4xl sm:text-5xl">%</span></p>
              <p className="pb-1 text-sm leading-5 text-muted-foreground">da implantação<br className="hidden sm:block" /> concluída</p>
            </div>
            <div className="mt-5">
              <ProgressBar percent={dashboard.overallPercent} state={overallProgressState} thick />
            </div>
            <p className="mt-3 text-sm leading-5 text-muted-foreground">
              <strong className="font-semibold text-card-foreground">{dashboard.completedTasks} de {dashboard.totalTasks}</strong> tarefas concluídas
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:gap-4">
            <MetricCard
              icon={Layers}
              label="Módulos concluídos"
              value={`${dashboard.completedModules} de ${dashboard.modules.length}`}
              note="módulos finalizados"
            />
            <MetricCard
              icon={ListChecks}
              label="Tarefas concluídas"
              value={`${dashboard.completedTasks} de ${dashboard.totalTasks}`}
              note="tarefas finalizadas"
            />
            <MetricCard
              icon={Flag}
              label="Fase atual"
              value={currentPhaseValue}
              note={currentPhaseNote}
            />
            <MetricCard
              icon={AlertTriangle}
              label="Itens em atraso"
              value={dashboard.delayedCount === 0 ? "" : String(dashboard.delayedCount)}
              note={
                dashboard.delayedCount > 0
                  ? "tarefas, fases ou previsões vencidas"
                  : warningTaskCount > 0
                    ? "nenhum atraso crítico — há avisos em andamento"
                    : "nenhuma etapa passou da data prevista"
              }
              valueBadge={dashboard.delayedCount === 0
                ? { state: "completed", label: "Nenhum atraso" }
                : { state: "overdue", label: `${dashboard.delayedCount} ${dashboard.delayedCount === 1 ? "item" : "itens"}` }}
            />
            {warningTaskCount > 0 && (
              <MetricCard
                icon={Clock3}
                label="Em andamento fora do prazo"
                value={String(warningTaskCount)}
                note="seguem em execução, com aviso de data prevista"
                valueBadge={{ state: "attention", label: `${warningTaskCount} ${warningTaskCount === 1 ? "aviso" : "avisos"}` }}
              />
            )}
          </div>
        </section>

        <section aria-labelledby="modules-heading" className="space-y-4 sm:space-y-5">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.17em] text-muted-foreground">Acompanhe cada parte</p>
              <h2 id="modules-heading" className="mt-1 text-2xl font-bold leading-8 text-foreground">Progresso por módulo</h2>
              <p className="mt-1 text-sm leading-5 text-muted-foreground">Toque em um módulo para ver suas fases e tarefas.</p>
            </div>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar módulos">
              {filterOptions.map((option) => {
                const selected = filter === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setFilter(option.value)}
                    className={`inline-flex min-h-9 items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold leading-4 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${selected ? "border-foreground bg-foreground text-background" : "border-border bg-card text-muted-foreground hover:text-foreground"}`}
                  >
                    {option.label}
                    <span className={`tabular-nums ${selected ? "opacity-80" : "opacity-70"}`}>{filterCounts[option.value]}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {visibleModules.length > 0 ? (
            <Accordion
              type="multiple"
              value={expandedModules}
              onValueChange={(values) => setExpandedModules(values)}
              className="space-y-4"
            >
              {visibleModules.map((module, index) => (
                <ModuleCard
                  key={module.id}
                  module={module}
                  index={index}
                  today={today}
                  onSignModule={(m) => setDialog({ kind: "module", id: m.id })}
                  onCancelModule={(m) => setDialog({ kind: "cancel-module", id: m.id })}
                  onSignItem={openSignItem}
                  onCancelItem={openCancelItem}
                  onSignPhase={openSignPhase}
                />
              ))}
            </Accordion>
          ) : (
            <div className="rounded-2xl border border-dashed border-border bg-card px-5 py-10 text-center">
              <Layers className="mx-auto h-7 w-7 text-muted-foreground" aria-hidden="true" />
              <p className="mt-3 text-sm font-semibold text-card-foreground">
                {dashboard.modules.length === 0 ? "Ainda não há etapas para mostrar." : "Nenhum módulo encontrado neste filtro."}
              </p>
              <p className="mt-1 text-xs leading-5 text-muted-foreground">
                {dashboard.modules.length === 0 ? "As etapas aparecerão aqui quando forem adicionadas ao plano." : "Escolha outro filtro para ver os demais módulos."}
              </p>
            </div>
          )}
        </section>
        </div>

        <div
          id="panel-signatures"
          role="tabpanel"
          aria-labelledby="tab-signatures"
          hidden={tab !== "signatures"}
        >
          <SignaturesTab
            signatures={allSignatures}
            clientName={clientName}
            scheduleTitle={schedule.title ?? schedule.client_name ?? undefined}
            startDate={schedule.start_date}
            onOpen={setDetailSignature}
            onPrintAll={() => triggerPrint("all")}
          />
        </div>

        <footer className="flex flex-col gap-2 border-t border-border pt-4 text-xs leading-5 text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <p className="inline-flex items-center gap-2"><RefreshCw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />Esta página é atualizada automaticamente conforme as tarefas avançam.</p>
          <p>Atualização automática a cada minuto · Assinatura disponível no link</p>
        </footer>
      </main>
      </div>

      {printMode === "all" && (
        <SignaturesDocument
          signatures={allSignatures}
          clientName={clientName}
          scheduleTitle={schedule.title ?? schedule.client_name ?? undefined}
          startDate={schedule.start_date}
        />
      )}
      {printMode === "single" && detailSignature && (
        <SingleSignatureDocument
          signature={detailSignature}
          clientName={clientName}
          scheduleTitle={schedule.title ?? schedule.client_name ?? undefined}
          startDate={schedule.start_date}
        />
      )}
      {detailSignature && (
        <SignatureDetailModal
          signature={detailSignature}
          clientName={clientName}
          scheduleTitle={schedule.title ?? schedule.client_name ?? undefined}
          startDate={schedule.start_date}
          onClose={() => setDetailSignature(null)}
          onPrint={() => triggerPrint("single")}
        />
      )}

      <SignatureDialog
        open={dialog !== null}
        onOpenChange={(open) => { if (!open) setDialog(null); }}
        title={dialogConfig.title}
        description={dialogConfig.description}
        warning={dialogConfig.warning}
        confirmLabel={dialogConfig.confirmLabel}
        onConfirm={handleConfirm}
        onSuccess={() => { /* reload já é feito dentro de handleConfirm */ }}
      />
    </div>
  );
}
