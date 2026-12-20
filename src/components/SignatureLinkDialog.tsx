import { useEffect, useMemo, useState } from "react";
import { Copy, ExternalLink, FileSignature, Link2, Loader2, MessageCircle, PenLine, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import {
  COR_PENDENTE_ASSINATURA,
  COR_VALIDADO,
  copiarTexto,
  linkAssinaturaUrl,
  mensagemWhatsApp,
  type TipoLinkAssinatura,
} from "@/lib/signatureLinks";

export type LinkTarget = {
  kind: TipoLinkAssinatura;
  ids: string[];
  /** Nome curto do alvo para o título do diálogo e a mensagem do WhatsApp. */
  titulo: string;
};

type LinkCriado = {
  id: string;
  token: string;
  target_kind: string;
  target_ids: string[];
  note: string | null;
};

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  scheduleId: string;
  clientName: string;
  target: LinkTarget | null;
  onCreated?: (link: LinkCriado) => void;
  /**
   * Quando informado (ex.: botão "Gerar / Copiar link" da tarefa ou do módulo),
   * o link é gerado e a mensagem pronta já vai para a área de transferência.
   */
  copiarAoGerar?: boolean;
};

/* ---------------------------------------------------------------------------
   "Link direto de assinatura": a equipe escolhe a etapa / o lote / o módulo,
   escreve a observação para o cliente e gera um link para enviar no WhatsApp.
   A observação fica salva junto do link e aparece em destaque na página de
   assinatura. Gerar um link novo para o mesmo alvo substitui o anterior ainda
   não assinado.
--------------------------------------------------------------------------- */
export function SignatureLinkDialog({ open, onOpenChange, scheduleId, clientName, target, onCreated, copiarAoGerar = false }: Props) {
  const [nota, setNota] = useState("");
  const [gerando, setGerando] = useState(false);
  const [criado, setCriado] = useState<LinkCriado | null>(null);

  const targetKey = `${target?.kind ?? ""}:${target?.ids?.join(",") ?? ""}`;
  useEffect(() => {
    if (open) {
      setNota("");
      setCriado(null);
      setGerando(false);
    }
  }, [open, targetKey]);

  const url = useMemo(() => (criado ? linkAssinaturaUrl(criado.token) : ""), [criado]);
  const mensagem = useMemo(
    () =>
      criado && target
        ? mensagemWhatsApp({
            cliente: clientName,
            titulo: target.titulo,
            tipo: criado.target_kind,
            observacao: criado.note,
            url,
          })
        : "",
    [criado, target, clientName, url],
  );

  const gerar = async () => {
    if (!target || target.ids.length === 0) return;
    setGerando(true);
    const { data, error } = await supabase.rpc("create_schedule_signature_link", {
      _schedule_id: scheduleId,
      _target_kind: target.kind,
      _target_ids: target.ids,
      _note: nota.trim() || null,
    });
    setGerando(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    const link = data as unknown as LinkCriado;
    if (!link?.token) {
      toast.error("O servidor não devolveu o link. Tente novamente.");
      return;
    }
    setCriado(link);
    onCreated?.(link);
    if (copiarAoGerar) {
      const novaUrl = linkAssinaturaUrl(link.token);
      const msg = mensagemWhatsApp({
        cliente: clientName,
        titulo: target.titulo,
        tipo: link.target_kind,
        observacao: link.note,
        url: novaUrl,
      });
      const copiou = await copiarTexto(msg);
      toast.success(copiou ? "Link de assinatura gerado e copiado" : "Link de assinatura gerado");
    } else {
      toast.success("Link de assinatura gerado");
    }
  };

  const copiarLink = async () => {
    const ok = await copiarTexto(url);
    if (ok) toast.success("Link copiado");
    else toast.error("Selecione o endereço acima e copie manualmente.");
  };

  const copiarMensagem = async () => {
    const ok = await copiarTexto(mensagem);
    if (ok) toast.success("Mensagem copiada — é só colar no WhatsApp");
    else toast.error("Selecione o texto e copie manualmente.");
  };

  const alvoLabel = target ? (target.kind === "module" ? "Módulo" : target.kind === "batch" ? "Etapas selecionadas" : "Etapa") : "";

  return (
    <Dialog open={open} onOpenChange={(v) => !gerando && onOpenChange(v)}>
      <DialogContent className="max-h-[92vh] max-w-lg overflow-y-auto p-0 sm:rounded-2xl">
        <div className="space-y-4 p-5">
          <DialogHeader>
            <div className="flex items-center gap-2">
              <FileSignature className="h-4 w-4 shrink-0" style={{ color: COR_VALIDADO }} aria-hidden="true" />
              <DialogTitle>Gerar / Copiar link de assinatura</DialogTitle>
            </div>
            <DialogDescription>
              {alvoLabel}: <strong className="font-semibold text-foreground">{target?.titulo || "—"}</strong>
              {target && target.kind === "batch" ? ` (${target.ids.length} etapas)` : ""}
            </DialogDescription>
          </DialogHeader>

          {!criado ? (
            <>
              <div className="space-y-1.5">
                <Label htmlFor="signature-link-note">Observação para o cliente</Label>
                <Textarea
                  id="signature-link-note"
                  rows={4}
                  value={nota}
                  onChange={(e) => setNota(e.target.value)}
                  maxLength={1200}
                  placeholder="Ex.: Etapa concluída em 19/12. Favor confirmar a validação da importação dos clientes."
                />
                <p className="text-xs leading-5 text-muted-foreground">
                  Opcional. Essa mensagem aparece em destaque acima do campo de assinatura — use para explicar
                  o que o cliente está confirmando.
                </p>
              </div>

              <div
                className="flex items-start gap-2 rounded-lg border px-3 py-2.5 text-xs leading-5"
                style={{ borderColor: `${COR_PENDENTE_ASSINATURA}66`, backgroundColor: `${COR_PENDENTE_ASSINATURA}14` }}
              >
                <Link2 className="mt-0.5 h-4 w-4 shrink-0" style={{ color: COR_PENDENTE_ASSINATURA }} aria-hidden="true" />
                <p className="text-foreground">
                  Ao gerar um novo link para {target?.kind === "batch" ? "este lote" : target?.kind === "module" ? "este módulo" : "esta etapa"}, o
                  link anterior ainda não assinado deixa de valer.
                </p>
              </div>
            </>
          ) : (
            <>
              <div
                className="flex items-center gap-2 rounded-lg border px-3 py-2.5 text-sm font-semibold"
                style={{ borderColor: `${COR_VALIDADO}66`, backgroundColor: `${COR_VALIDADO}14`, color: COR_VALIDADO }}
                role="status"
              >
                <Link2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                Link gerado — envie para o cliente
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="signature-link-url">Link de assinatura</Label>
                <div className="flex items-center gap-2">
                  <input
                    id="signature-link-url"
                    readOnly
                    value={url}
                    onFocus={(e) => e.currentTarget.select()}
                    className="h-10 min-w-0 flex-1 rounded-md border border-input bg-muted/50 px-3 text-xs font-mono text-foreground"
                  />
                  <Button type="button" variant="outline" size="sm" className="h-10 shrink-0" onClick={() => void copiarLink()}>
                    <Copy className="h-4 w-4" /> Copiar
                  </Button>
                </div>
              </div>

              <div className="grid gap-2 sm:grid-cols-2">
                <Button type="button" onClick={() => void copiarMensagem()} className="min-h-10">
                  <MessageCircle className="h-4 w-4" /> Copiar mensagem p/ WhatsApp
                </Button>
                <Button type="button" variant="outline" asChild className="min-h-10">
                  <a href={url} target="_blank" rel="noreferrer">
                    <ExternalLink className="h-4 w-4" /> Abrir página de assinatura
                  </a>
                </Button>
              </div>

              {mensagem && (
                <div className="space-y-1">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                    Prévia da mensagem
                  </p>
                  <pre className="max-h-40 overflow-y-auto whitespace-pre-wrap break-words rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs leading-5 text-foreground">
                    {mensagem}
                  </pre>
                </div>
              )}

              <p className="text-xs leading-5 text-muted-foreground">
                A página de assinatura mostra apenas {target?.kind === "module" ? "o módulo" : target?.kind === "batch" ? "as etapas selecionadas" : "a etapa"},
                a observação e o campo de assinatura. Ao assinar, a validação aparece aqui e no relatório do cliente
                automaticamente.
              </p>
            </>
          )}
        </div>

        <DialogFooter className="border-t border-border px-5 py-3">
          {!criado ? (
            <>
              <Button type="button" variant="ghost" onClick={() => onOpenChange(false)} disabled={gerando}>
                Cancelar
              </Button>
              <Button type="button" onClick={() => void gerar()} disabled={gerando || !target?.ids?.length}>
                {gerando ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" /> Gerando…
                  </>
                ) : (
                  <>
                    <PenLine className="h-4 w-4" /> Gerar link
                  </>
                )}
              </Button>
            </>
          ) : (
            <>
              <Button type="button" variant="ghost" onClick={() => setCriado(null)}>
                <RefreshCw className="h-4 w-4" /> Editar observação
              </Button>
              <Button type="button" onClick={() => onOpenChange(false)}>
                Concluir
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
