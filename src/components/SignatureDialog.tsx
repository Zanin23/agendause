import { useState } from "react";
import { X, PenLine, Loader2, AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { SignaturePad } from "@/components/SignaturePad";

export type SignatureInput = {
  name: string;
  email: string;
  signature: string;
};

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  confirmLabel?: string;
  /** Executa a assinatura (chamada à RPC). Retorna true em caso de sucesso. */
  onConfirm: (input: SignatureInput) => Promise<boolean>;
  onSuccess?: () => void;
  /** Quando false, esconde os campos de nome/e-mail (ex.: aceite já tem o nome). */
  requireIdentity?: boolean;
  /** Aviso em destaque (ex.: assinar módulo inteiro inclui etapas pendentes). */
  warning?: string;
};

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/;

/**
 * Diálogo de assinatura reutilizável para os 4 momentos do cronograma
 * (recebimento, conclusão de etapa/módulo e cancelamento). Coleta nome, e-mail
 * e a assinatura manuscrita e delega a gravação ao `onConfirm`.
 */
export function SignatureDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel = "Assinar",
  onConfirm,
  onSuccess,
  requireIdentity = true,
  warning,
}: Props) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [signature, setSignature] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (!open) return null;

  const reset = () => {
    setName("");
    setEmail("");
    setSignature(null);
    setSubmitting(false);
  };

  const close = () => {
    if (submitting) return;
    onOpenChange(false);
    reset();
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (requireIdentity && !name.trim()) {
      toast.error("Informe o nome de quem está assinando.");
      return;
    }
    const mail = email.trim();
    if (requireIdentity && (!mail || !EMAIL_RE.test(mail))) {
      toast.error("Informe um e-mail válido.");
      return;
    }
    if (!signature) {
      toast.error("Desenhe a assinatura ou envie um PDF para confirmar.");
      return;
    }
    setSubmitting(true);
    try {
      const ok = await onConfirm({
        name: name.trim() || "—",
        email: mail,
        signature,
      });
      if (!ok) {
        toast.error("Não foi possível registrar a assinatura. Tente novamente.");
        setSubmitting(false);
        return;
      }
      toast.success("Assinatura registrada com sucesso.");
      onOpenChange(false);
      reset();
      onSuccess?.();
    } catch {
      toast.error("Falha ao registrar a assinatura.");
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={close}
    >
      <div
        className="flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl bg-card text-card-foreground shadow-2xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
          <div className="min-w-0">
            <h2 className="text-base font-semibold leading-6">{title}</h2>
            {description && (
              <p className="mt-1 text-sm leading-5 text-muted-foreground">{description}</p>
            )}
          </div>
          <Button type="button" variant="ghost" size="icon" onClick={close} disabled={submitting} aria-label="Fechar">
            <X className="h-4 w-4" />
          </Button>
        </div>

        <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 py-4">
          {warning && (
            <div className="flex items-start gap-2 rounded-lg border border-[#D97706]/40 bg-[#D97706]/10 px-3 py-2.5 text-sm text-[#7C2D12]">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#D97706]" aria-hidden="true" />
              <p className="leading-5">{warning}</p>
            </div>
          )}
          {requireIdentity && (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="sign-name">Nome completo *</Label>
                <Input
                  id="sign-name"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Seu nome completo"
                  autoComplete="name"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="sign-email">E-mail *</Label>
                <Input
                  id="sign-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="voce@empresa.com"
                  autoComplete="email"
                />
              </div>
            </div>
          )}

          <SignaturePad
            label="Assinatura *"
            onChange={setSignature}
            allowPdf
            height={170}
          />

          <div className="flex items-center justify-end gap-2 pt-1">
            <Button type="button" variant="ghost" onClick={close} disabled={submitting}>
              Cancelar
            </Button>
            <Button type="submit" disabled={submitting} className="min-w-32">
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" /> Registrando…
                </>
              ) : (
                <>
                  <PenLine className="h-4 w-4" /> {confirmLabel}
                </>
              )}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
