import { Component, type ErrorInfo, type ReactNode } from "react";
import { AppHeader } from "@/components/AppHeader";
import { Button } from "@/components/ui/button";

/* ---------------------------------------------------------------------------
   Rede de proteção da interface.

   Sem isso, qualquer erro de renderização (por exemplo uma data inválida
   vinda do banco) derrubava a árvore inteira do React: a tela congelava em
   branco e parecia que "o sistema travou". Aqui o erro vira uma mensagem
   amigável com botão de recarregar, mantendo o cabeçalho e a navegação.
--------------------------------------------------------------------------- */

type Props = { children: ReactNode };
type State = { erro: Error | null };

export class ErrorBoundary extends Component<Props, State> {
  state: State = { erro: null };

  static getDerivedStateFromError(error: Error): State {
    return { erro: error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("[TreinaCheck] erro de renderização:", error, info?.componentStack);
  }

  private recarregar = () => {
    this.setState({ erro: null });
    window.location.reload();
  };

  private voltar = () => {
    this.setState({ erro: null });
    window.location.assign("/cronogramas");
  };

  render() {
    if (!this.state.erro) return this.props.children;
    return (
      <div className="min-h-screen bg-background">
        <AppHeader />
        <main className="max-w-2xl mx-auto px-4 py-16 text-center space-y-4">
          <h1 className="text-2xl font-semibold">Não foi possível abrir esta tela</h1>
          <p className="text-sm text-muted-foreground">
            Algo inesperado aconteceu ao montar a página (geralmente um dado em formato inválido,
            como uma data fora do padrão). Nada foi perdido — tente recarregar.
          </p>
          <p className="text-xs text-muted-foreground break-words">
            Detalhe técnico: {this.state.erro?.message || "erro desconhecido"}
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            <Button onClick={this.recarregar}>Recarregar</Button>
            <Button variant="outline" onClick={this.voltar}>Voltar aos cronogramas</Button>
          </div>
        </main>
      </div>
    );
  }
}

export default ErrorBoundary;
