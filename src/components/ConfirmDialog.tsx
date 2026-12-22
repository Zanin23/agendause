import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";

/* Confirmação própria (no lugar do confirm() nativo): mesma cara do resto do
   app, com contexto do que será perdido e botões claros em português.
   Uso: const confirm = useConfirm(); if (!(await confirm("Remover?"))) return; */

export type ConfirmOptions = {
  title?: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
};

type ConfirmFn = (message: string, options?: ConfirmOptions) => Promise<boolean>;

const ConfirmContext = createContext<ConfirmFn>(async () => false);

export const useConfirm = () => useContext(ConfirmContext);

/* Acesso imperativo para handlers fora de componentes/hooks. O provider
   registra o handler ao montar; sem provider, cai no confirm nativo. */
let handler: ConfirmFn | null = null;

export const confirmDialog: ConfirmFn = (message, options) =>
  handler ? handler(message, options) : Promise.resolve(window.confirm(message));

type Pending = { message: string; options: ConfirmOptions; resolve: (value: boolean) => void };

export const ConfirmProvider = ({ children }: { children: ReactNode }) => {
  const [pending, setPending] = useState<Pending | null>(null);
  const pendingRef = useRef<Pending | null>(null);

  const confirm = useCallback<ConfirmFn>((message, options = {}) => {
    return new Promise<boolean>((resolve) => {
      const next = { message, options, resolve };
      pendingRef.current = next;
      setPending(next);
    });
  }, []);

  handler = confirm;

  const answer = (value: boolean) => {
    pendingRef.current?.resolve(value);
    pendingRef.current = null;
    setPending(null);
  };

  const destructive = pending?.options.destructive ?? true;

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      <Dialog open={!!pending} onOpenChange={(open) => !open && answer(false)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{pending?.options.title ?? "Tem certeza?"}</DialogTitle>
            <DialogDescription className="whitespace-pre-line">
              {pending?.options.description ?? pending?.message}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:gap-2">
            <Button type="button" variant="outline" onClick={() => answer(false)} autoFocus>
              {pending?.options.cancelLabel ?? "Cancelar"}
            </Button>
            <Button
              type="button"
              variant={destructive ? "destructive" : "default"}
              onClick={() => answer(true)}
            >
              {pending?.options.confirmLabel ?? "Confirmar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </ConfirmContext.Provider>
  );
};
