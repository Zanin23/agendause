import { publicUrl } from "@/lib/publicUrl";

/* ---------------------------------------------------------------------------
   Links diretos de assinatura do cronograma.

   A equipe gera um link para uma etapa, um lote de etapas ou um módulo e
   envia ao cliente (normalmente por WhatsApp). O cliente abre uma página
   simples, lê a observação da equipe e assina uma única vez — a assinatura
   vale para todas as etapas do link.

   Cores semânticas fixas (não dependem do tema):
     · verde #16A34A  -> Validado / Assinado
     · âmbar #D97706  -> Pendente de assinatura
--------------------------------------------------------------------------- */

export const COR_VALIDADO = "#16A34A";
export const COR_PENDENTE_ASSINATURA = "#D97706";

export { estaConcluida } from "@/lib/schedule";

/** Etapa concluída pela equipe aguardando a assinatura do cliente. */
export const assinaturaPendente = (item?: {
  status?: string | null;
  validated_at?: string | null;
  cancelled_at?: string | null;
  signature_dismissed_at?: string | null;
} | null) =>
  Boolean(item) &&
  item!.status === "done" &&
  !item!.validated_at &&
  !item!.cancelled_at &&
  !item!.signature_dismissed_at;

/** Pendência de assinatura antiga que a equipe dispensou de propósito. */
export const assinaturaDispensada = (item?: {
  status?: string | null;
  validated_at?: string | null;
  cancelled_at?: string | null;
  signature_dismissed_at?: string | null;
} | null) =>
  Boolean(item) &&
  item!.status === "done" &&
  !item!.validated_at &&
  !item!.cancelled_at &&
  Boolean(item!.signature_dismissed_at);

/** Endereço público da página de assinatura do link. */
export const linkAssinaturaUrl = (token: string) => publicUrl(`/assinatura/${token}`);

export type TipoLinkAssinatura = "item" | "batch" | "module";

export const rotuloTipoLink = (kind: string) =>
  kind === "module" ? "Módulo" : kind === "batch" ? "Etapas em lote" : "Etapa";

/** Monta a mensagem pronta para colar no WhatsApp. */
export function mensagemWhatsApp(args: {
  cliente?: string | null;
  titulo: string;
  tipo: TipoLinkAssinatura | string;
  observacao?: string | null;
  url: string;
}): string {
  const { cliente, titulo, tipo, observacao, url } = args;
  const linhas: string[] = [];
  linhas.push(cliente ? `Olá! Segue o link para assinatura de ${cliente}:` : "Olá! Segue o link para assinatura:");
  linhas.push("");
  linhas.push(tipo === "module" ? `Módulo: ${titulo}` : tipo === "batch" ? `Etapas: ${titulo}` : `Etapa: ${titulo}`);
  const obs = (observacao || "").trim();
  if (obs) {
    linhas.push("");
    linhas.push(`Observação: ${obs}`);
  }
  linhas.push("");
  linhas.push(url);
  return linhas.join("\n");
}

/** Copia texto para a área de transferência, com alternativa para navegadores restritos. */
export async function copiarTexto(texto: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(texto);
    return true;
  } catch {
    try {
      const area = document.createElement("textarea");
      area.value = texto;
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(area);
      return ok;
    } catch {
      return false;
    }
  }
}

/** IP do assinante (best-effort, apenas para auditoria). */
export async function obterIpCliente(): Promise<string> {
  try {
    const ctrl = new AbortController();
    const t = window.setTimeout(() => ctrl.abort(), 2500);
    const res = await fetch("https://api.ipify.org?format=text", { signal: ctrl.signal });
    window.clearTimeout(t);
    if (res.ok) return (await res.text()).trim();
  } catch {
    /* sem rede ou bloqueado — segue sem IP */
  }
  return "";
}

/** Motivo amigável quando o link não pode ser assinado. */
export function motivoLinkIndisponivel(reason?: string | null): string {
  switch (reason) {
    case "revoked":
      return "Este link foi substituído por um novo link enviado pela equipe. Use o link mais recente.";
    case "expired":
      return "Este link expirou. Solicite um novo link à equipe da Use Sistemas.";
    case "not_found":
      return "Link de assinatura não encontrado. Confira se copiou o endereço completo.";
    case "signature_required":
      return "Assine no campo indicado para confirmar.";
    case "name_required":
      return "Informe o nome de quem está assinando.";
    default:
      return "Não foi possível registrar a assinatura. Tente novamente.";
  }
}
