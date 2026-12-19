import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import { format, isValid } from "date-fns";
import { ptBR } from "date-fns/locale";
import {
  AlertTriangle,
  BadgeCheck,
  CalendarDays,
  CheckCircle2,
  Loader2,
  MessageSquareQuote,
  PenLine,
  RefreshCw,
  Stamp,
} from "lucide-react";
import { toast } from "sonner";
import { SEO } from "@/components/SEO";
import { SignaturePad } from "@/components/SignaturePad";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import logoAsset from "@/assets/logo-use-sistemas.png.asset.json";
import { supabase } from "@/integrations/supabase/client";
import {
  COR_PENDENTE_ASSINATURA,
  COR_VALIDADO,
  motivoLinkIndisponivel,
  obterIpCliente,
} from "@/lib/signatureLinks";

type LinkInfo = {
  id: string;
  token: string;
  target_kind: "item" | "batch" | "module" | string;
  note: string | null;
  created_at: string;
  created_by_name: string | null;
  expires_at: string | null;
  revoked_at: string | null;
  signed_at: string | null;
  signer_name: string | null;
  signer_email: string | null;
  signature: string | null;
};

type LinkItem = {
  id: string;
  title: string;
  phase_title: string | null;
  planned_date: string | null;
  done_date: string | null;
  status: string;
  validated_at: string | null;
  validated_by: string | null;
  cancelled_at: string | null;
  cancelled_by: string | null;
};

type LinkModule = {
  id: string;
  title: string;
  description: string | null;
  planned_start_date: string | null;
  planned_end_date: string | null;
  actual_end_date: string | null;
  validated_at: string | null;
  validated_by: string | null;
  cancelled_at: string | null;
  cancelled_by: string | null;
};

type LinkSchedule = {
  id: string;
  client_name: string;
  kind: string | null;
  title: string | null;
  subject: string | null;
  start_date: string | null;
};

type LinkPayload = {
  link: LinkInfo;
  schedule: LinkSchedule;
  items: LinkItem[];
  module: LinkModule | null;
};

type AssinarResposta = {
  ok?: boolean;
  already_signed?: boolean;
  reason?: string;
  signed_count?: number;
  signed_at?: string;
  signer_name?: string;
  target_kind?: string;
};

const dataSegura = (valor?: string | null) => {
  if (!valor) return null;
  const d = valor.length === 10 ? new Date(`${valor}T12:00:00`) : new Date(valor);
  return isValid(d) ? d : null;
};

const dataLonga = (valor?: string | null) => {
  const d = dataSegura(valor);
  return d ? format(d, "d 'de' MMMM 'de' yyyy", { locale: ptBR }) : null;
};

const dataCurta = (valor?: string | null) => {
  const d = dataSegura(valor);
  return d ? format(d, "dd/MM/yyyy", { locale: ptBR }) : null;
};

const dataHora = (valor?: string | null) => {
  const d = dataSegura(valor);
  return d ? format(d, "dd/MM/yyyy 'às' HH:mm", { locale: ptBR }) : null;
};

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/;

/** "Cronograma" | "Etapas" | "Módulo" — para o título da página. */
const tituloDoAlvo = (tipo: string) =>
  tipo === "module" ? "Módulo" : tipo === "batch" ? "Etapas" : "Etapa";

export default function PublicSignaturePage() {
  const { token } = useParams();
  const [payload, setPayload] = useState<LinkPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [naoEncontrado, setNaoEncontrado] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [signature, setSignature] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [motivo, setMotivo] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    if (!token) {
      setLoading(false);
      setNaoEncontrado(true);
      return;
    }
    const { data, error } = await supabase.rpc("get_signature_link_by_token", { _token: token });
    if (error) {
      toast.error("Não foi possível carregar o link de assinatura.");
      setNaoEncontrado(true);
      setPayload(null);
    } else if (!data) {
      setNaoEncontrado(true);
      setPayload(null);
    } else {
      setPayload(data as unknown as LinkPayload);
      setNaoEncontrado(false);
    }
    setLoading(false);
  }, [token]);

  useEffect(() => {
    setLoading(true);
    void carregar();
  }, [carregar]);

  const link = payload?.link;
  const schedule = payload?.schedule;
  const moduleInfo = payload?.module ?? null;
  const items = useMemo(() => payload?.items ?? [], [payload]);

  const cliente = useMemo(() => {
    if (!schedule) return "";
    return schedule.kind === "livre"
      ? schedule.title || schedule.client_name || "Cronograma"
      : schedule.client_name || schedule.title || "Cronograma";
  }, [schedule]);

  const titulo = useMemo(() => {
    if (!link) return "";
    if (link.target_kind === "module") return moduleInfo?.title || "Módulo";
    if (items.length === 0) return "Etapas";
    if (items.length === 1) return items[0].title;
    return `${items.length} etapas`;
  }, [link, moduleInfo, items]);

  const assinado = Boolean(link?.signed_at) || Boolean(moduleInfo?.validated_at);
  const indisponivel = Boolean(link?.revoked_at) || (Boolean(link?.expires_at) && !assinado && new Date(link!.expires_at!) < new Date());
  const motivoIndisponivel = link?.revoked_at ? "revoked" : link?.expires_at && new Date(link.expires_at) < new Date() ? "expired" : null;

  const submit = async (evento: React.FormEvent) => {
    evento.preventDefault();
    if (!token || !link) return;
    if (name.trim().length < 3) {
      setMotivo("Informe o nome completo de quem está assinando.");
      return;
    }
    const mail = email.trim();
    if (!mail || !EMAIL_RE.test(mail)) {
      setMotivo("Informe um e-mail válido.");
      return;
    }
    if (!signature) {
      setMotivo("Assine no campo indicado para confirmar.");
      return;
    }
    setMotivo(null);
    setEnviando(true);
    const ip = await obterIpCliente();
    const { data, error } = await supabase.rpc("sign_signature_link", {
      _token: token,
      _name: name.trim(),
      _email: mail,
      _signature: signature,
      _ip: ip,
    });
    setEnviando(false);
    if (error) {
      setMotivo(error.message);
      return;
    }
    const resultado = (data ?? {}) as AssinarResposta;
    if (!resultado.ok) {
      setMotivo(motivoLinkIndisponivel(resultado.reason));
      await carregar();
      return;
    }
    toast.success(
      resultado.already_signed && !resultado.signed_count
        ? "Essas etapas já estavam validadas."
        : "Assinatura registrada com sucesso.",
    );
    setSignature(null);
    await carregar();
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  if (loading) {
    return (
      <div className="grid min-h-screen place-items-center bg-background px-4 text-sm text-muted-foreground">
        <span className="flex items-center gap-2">
          <Loader2 className="h-4 w-4 animate-spin" /> Carregando link de assinatura…
        </span>
      </div>
    );
  }

  if (naoEncontrado || !payload || !link || !schedule) {
    return (
      <div className="grid min-h-screen place-items-center bg-background px-6 text-center">
        <div className="max-w-md space-y-3">
          <AlertTriangle className="mx-auto h-9 w-9 text-[#D97706]" aria-hidden="true" />
          <h1 className="text-xl font-semibold">Link de assinatura não encontrado</h1>
          <p className="text-sm leading-6 text-muted-foreground">
            Confira se o endereço foi copiado por completo ou solicite um novo link à equipe da Use Sistemas.
          </p>
        </div>
      </div>
    );
  }

  const variacao = tituloDoAlvo(link.target_kind);
  const observacao = (link.note || "").trim();

  return (
    <div className="min-h-screen bg-background text-foreground">
      <SEO
        title={`Assinatura — ${cliente}`}
        description={`Assine ${variacao.toLowerCase()} do cronograma de ${cliente}.`}
        path={`/assinatura/${token ?? ""}`}
      />

      <header className="border-b border-border bg-card/70 backdrop-blur">
        <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-3 sm:px-6">
          <img src={logoAsset.url} alt="Use Sistemas" className="h-8 w-auto shrink-0" />
          <div className="min-w-0 border-l border-border pl-3">
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
              Assinatura do cronograma
            </p>
            <p className="truncate text-sm font-semibold leading-tight">{cliente}</p>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-5 px-4 py-6 sm:space-y-6 sm:px-6 sm:py-10">
        {assinado && (
          <section
            className="flex items-start gap-3 rounded-2xl border px-4 py-4 sm:px-5"
            style={{ borderColor: `${COR_VALIDADO}66`, backgroundColor: `${COR_VALIDADO}14` }}
            aria-live="polite"
          >
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" style={{ color: COR_VALIDADO }} aria-hidden="true" />
            <div className="min-w-0">
              <p className="text-sm font-semibold leading-5" style={{ color: COR_VALIDADO }}>
                Assinado — validado
              </p>
              <p className="mt-1 text-sm leading-5 text-foreground">
                {link.signer_name || moduleInfo?.validated_by || "Pessoa autorizada"} confirmou
                {dataHora(link.signed_at) ? ` em ${dataHora(link.signed_at)}` : ""}.
              </p>
              {link.signature && (
                <div className="mt-3 rounded-xl border border-border bg-[#FBFBF9] px-3 py-2">
                  <img
                    src={link.signature}
                    alt={`Assinatura de ${link.signer_name ?? "pessoa autorizada"}`}
                    className="mx-auto max-h-28 max-w-full object-contain"
                  />
                </div>
              )}
            </div>
          </section>
        )}

        {!assinado && indisponivel && (
          <section
            className="flex items-start gap-3 rounded-2xl border px-4 py-4 sm:px-5"
            style={{ borderColor: `${COR_PENDENTE_ASSINATURA}66`, backgroundColor: `${COR_PENDENTE_ASSINATURA}14` }}
            role="alert"
          >
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" style={{ color: COR_PENDENTE_ASSINATURA }} aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold leading-5" style={{ color: COR_PENDENTE_ASSINATURA }}>
                Este link não está mais disponível
              </p>
              <p className="mt-1 text-sm leading-5 text-foreground">{motivoLinkIndisponivel(motivoIndisponivel)}</p>
            </div>
          </section>
        )}

        {!assinado && !indisponivel && (
          <section
            className="flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold"
            style={{ backgroundColor: COR_PENDENTE_ASSINATURA, color: "#1C1917" }}
            aria-live="polite"
          >
            <Stamp className="h-4 w-4 shrink-0" aria-hidden="true" />
            Pendente de assinatura
          </section>
        )}

        <Card>
          <CardContent className="space-y-4 p-4 sm:p-5">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                {variacao}
              </p>
              <h1 className="mt-1 break-words text-xl font-bold leading-7 sm:text-2xl">{titulo}</h1>
              <p className="mt-1 text-xs leading-5 text-muted-foreground">
                {cliente}
                {dataLonga(schedule.start_date) ? ` · Início em ${dataLonga(schedule.start_date)}` : ""}
              </p>
            </div>

            {link.target_kind === "module" ? (
              moduleInfo && (
                <div className="rounded-xl border border-border bg-muted/30 px-3 py-3 text-sm">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                    {dataCurta(moduleInfo.planned_start_date) && (
                      <span className="inline-flex items-center gap-1.5">
                        <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
                        Início previsto: {dataCurta(moduleInfo.planned_start_date)}
                      </span>
                    )}
                    {dataCurta(moduleInfo.planned_end_date) && (
                      <span className="inline-flex items-center gap-1.5">
                        <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
                        Finalização prevista: {dataCurta(moduleInfo.planned_end_date)}
                      </span>
                    )}
                  </div>
                  {moduleInfo.description && (
                    <p className="mt-2 whitespace-pre-line break-words text-sm leading-5 text-foreground">
                      {moduleInfo.description}
                    </p>
                  )}
                  {moduleInfo.validated_at && (
                    <span
                      className="mt-3 inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-semibold leading-4 text-white"
                      style={{ backgroundColor: COR_VALIDADO }}
                    >
                      <BadgeCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      Validado{moduleInfo.validated_by ? ` por ${moduleInfo.validated_by}` : ""}
                      {dataCurta(moduleInfo.validated_at) ? ` · ${dataCurta(moduleInfo.validated_at)}` : ""}
                    </span>
                  )}
                </div>
              )
            ) : (
              <ul className="space-y-2">
                {items.map((item) => {
                  const validado = Boolean(item.validated_at) || item.status === "validated";
                  return (
                    <li
                      key={item.id}
                      className="flex items-start justify-between gap-3 rounded-xl border border-border bg-background px-3 py-2.5"
                    >
                      <div className="min-w-0">
                        <p className="break-words text-sm font-medium leading-5">{item.title}</p>
                        <p className="mt-0.5 text-xs leading-4 text-muted-foreground">
                          {[
                            item.phase_title,
                            dataCurta(item.done_date)
                              ? `Concluída em ${dataCurta(item.done_date)}`
                              : dataCurta(item.planned_date)
                                ? `Prevista para ${dataCurta(item.planned_date)}`
                                : null,
                          ]
                            .filter(Boolean)
                            .join(" · ") || "Data a definir"}
                        </p>
                      </div>
                      {validado ? (
                        <span
                          className="inline-flex shrink-0 items-center gap-1.5 rounded-md px-2 py-1 text-[11px] font-semibold leading-4 text-white"
                          style={{ backgroundColor: COR_VALIDADO }}
                        >
                          <BadgeCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          Validado
                        </span>
                      ) : (
                        <span
                          className="inline-flex shrink-0 items-center gap-1.5 rounded-md px-2 py-1 text-[11px] font-semibold leading-4"
                          style={{ backgroundColor: COR_PENDENTE_ASSINATURA, color: "#1C1917" }}
                        >
                          <Stamp className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          Pendente
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}

            {observacao && (
              <div
                className="rounded-xl border-l-4 bg-muted/40 px-4 py-3"
                style={{ borderLeftColor: COR_PENDENTE_ASSINATURA }}
              >
                <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                  <MessageSquareQuote className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  Observação para o cliente
                </p>
                <p className="mt-1.5 whitespace-pre-line break-words text-sm font-medium leading-6 text-foreground">
                  {observacao}
                </p>
              </div>
            )}
          </CardContent>
        </Card>

        {!assinado && !indisponivel && (
          <Card>
            <CardContent className="space-y-4 p-4 sm:p-5">
              <div>
                <h2 className="text-base font-semibold leading-6">Assinar {variacao.toLowerCase()}</h2>
                <p className="mt-0.5 text-xs leading-5 text-muted-foreground">
                  {link.target_kind === "module"
                    ? "Ao assinar, você confirma a finalização deste módulo."
                    : items.length > 1
                      ? `Uma única assinatura confirma as ${items.length} etapas listadas acima.`
                      : "Ao assinar, você confirma a conclusão da etapa acima."}
                </p>
              </div>

              {motivo && (
                <div
                  className="flex items-start gap-2 rounded-lg border px-3 py-2.5 text-sm"
                  style={{ borderColor: `${COR_PENDENTE_ASSINATURA}66`, backgroundColor: `${COR_PENDENTE_ASSINATURA}14` }}
                  role="alert"
                >
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" style={{ color: COR_PENDENTE_ASSINATURA }} aria-hidden="true" />
                  <p className="leading-5">{motivo}</p>
                </div>
              )}

              <form onSubmit={submit} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="assinatura-nome">Nome completo *</Label>
                  <Input
                    id="assinatura-nome"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Seu nome completo"
                    autoComplete="name"
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="assinatura-email">E-mail *</Label>
                  <Input
                    id="assinatura-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="voce@empresa.com"
                    autoComplete="email"
                    required
                  />
                </div>

                <SignaturePad
                  label="Assinatura *"
                  onChange={setSignature}
                  allowPdf
                  height={170}
                />

                <Button type="submit" disabled={enviando} className="w-full" size="lg">
                  {enviando ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" /> Registrando…
                    </>
                  ) : (
                    <>
                      <PenLine className="h-4 w-4" /> Confirmar assinatura
                    </>
                  )}
                </Button>
              </form>

              <p className="flex items-start gap-1.5 text-[11px] leading-4 text-muted-foreground">
                <RefreshCw className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
                Ao assinar, a equipe e o relatório de acompanhamento são atualizados automaticamente.
              </p>
            </CardContent>
          </Card>
        )}

        <p className="pb-4 text-center text-[11px] leading-4 text-muted-foreground">
          Use Sistemas · Departamento de Implantação
        </p>
      </main>
    </div>
  );
}
