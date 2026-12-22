import { useEffect, useRef, useState } from "react";
import { Input } from "@/components/ui/input";

type Props = {
  /** Data salva (yyyy-MM-dd) ou "" / null quando vazia. */
  value: string | null;
  /** Chamado uma única vez, ao sair do campo (ou Enter), com a data final. */
  onCommit: (value: string) => void;
  disabled?: boolean;
  "aria-label"?: string;
};

/**
 * Campo de data que só confirma ao sair do campo.
 *
 * O <input type="date"> nativo dispara onChange a cada trecho digitado que
 * já forma uma data válida (ex.: ao digitar o ano, passa por 0002, 0020,
 * 0202...). Se cada onChange salvar e abrir diálogo, a pessoa nunca consegue
 * terminar de digitar a data certa. Aqui a digitação fica local e o
 * onCommit roda uma vez só, no blur/Enter, com o valor final.
 */
export function DateField({ value, onCommit, disabled, ...rest }: Props) {
  const salvo = value || "";
  const [rascunho, setRascunho] = useState(salvo);
  const focado = useRef(false);

  // Se a data salva mudar por fora (recarregar, cascata), acompanha —
  // mas nunca por cima de uma digitação em andamento.
  useEffect(() => {
    if (!focado.current) setRascunho(salvo);
  }, [salvo]);

  const cancelando = useRef(false);
  const confirmar = () => {
    focado.current = false;
    if (cancelando.current) {
      cancelando.current = false;
      setRascunho(salvo);
      return;
    }
    if (rascunho !== salvo) onCommit(rascunho);
  };

  return (
    <Input
      type="date"
      value={rascunho}
      disabled={disabled}
      onFocus={() => {
        focado.current = true;
      }}
      onChange={(e) => setRascunho(e.target.value)}
      onBlur={confirmar}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") {
          cancelando.current = true;
          e.currentTarget.blur();
        }
      }}
      {...rest}
    />
  );
}
