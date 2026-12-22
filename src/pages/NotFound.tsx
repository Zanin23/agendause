import { useLocation, Link } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import { ArrowLeft, CalendarDays } from "lucide-react";
import { AppHeader } from "@/components/AppHeader";
import { Button } from "@/components/ui/button";

const NotFound = () => {
  const location = useLocation();

  return (
    <div className="min-h-screen bg-background">
      <Helmet>
        <title>Página não encontrada — TreinaCheck</title>
        <meta name="description" content="A página que você procura não existe ou foi removida." />
        <meta name="robots" content="noindex" />
        <meta property="og:title" content="Página não encontrada — TreinaCheck" />
        <meta property="og:description" content="A página que você procura não existe ou foi removida." />
        <meta property="og:url" content={`https://agendause.vercel.app${location.pathname}`} />
      </Helmet>
      <AppHeader />
      <main className="mx-auto grid max-w-6xl place-items-center px-4 py-20 text-center sm:px-6">
        <div className="space-y-3">
          <p className="text-5xl font-semibold text-primary" aria-hidden="true">404</p>
          <h1 className="text-2xl font-semibold">Página não encontrada</h1>
          <p className="mx-auto max-w-md text-muted-foreground">
            O endereço pode ter sido alterado ou removido. Confira o link recebido ou volte para o início.
          </p>
          <div className="flex flex-wrap justify-center gap-2 pt-2">
            <Button asChild>
              <Link to="/">
                <ArrowLeft className="h-4 w-4" /> Voltar ao início
              </Link>
            </Button>
            <Button asChild variant="outline">
              <Link to="/agenda">
                <CalendarDays className="h-4 w-4" /> Ir para a agenda
              </Link>
            </Button>
          </div>
        </div>
      </main>
    </div>
  );
};

export default NotFound;
