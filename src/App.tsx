import { lazy, Suspense } from "react";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { AuthProvider, useAuth } from "@/hooks/useAuth";
import { WorkspaceProvider } from "@/hooks/useWorkspace";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import { ErrorBoundary } from "@/components/ErrorBoundary";

const CommandPalette = lazy(() =>
  import("@/components/CommandPalette").then(({ CommandPalette: Component }) => ({ default: Component })),
);
const Auth = lazy(() => import("./pages/Auth"));
const ResetPassword = lazy(() => import("./pages/ResetPassword"));
const Home = lazy(() => import("./pages/Home"));
const HomeExperimental = lazy(() => import("./pages/HomeExperimental"));
const Dashboard = lazy(() => import("./pages/Dashboard"));
const Reports = lazy(() => import("./pages/Reports"));
const Implantacoes = lazy(() => import("./pages/Implantacoes"));
const EmpresasPerdidas = lazy(() => import("./pages/EmpresasPerdidas"));
const TrainingDetail = lazy(() => import("./pages/TrainingDetail"));
const PrintAgenda = lazy(() => import("./pages/PrintAgenda"));
const TrainingTerm = lazy(() => import("./pages/TrainingTerm"));
const GuestAccept = lazy(() => import("./pages/GuestAccept"));
const CancellationTermPublic = lazy(() => import("./pages/CancellationTermPublic"));
const NotFound = lazy(() => import("./pages/NotFound"));
const Schedules = lazy(() => import("./pages/Schedules"));
const ScheduleNew = lazy(() => import("./pages/ScheduleNew"));
const ScheduleEditor = lazy(() => import("./pages/ScheduleEditor"));
const SchedulePrint = lazy(() => import("./pages/SchedulePrint"));
const SchedulePublic = lazy(() => import("./pages/SchedulePublic"));
const SignatureLinkPublic = lazy(() => import("@/components/PublicSignaturePage"));
const SurveyPublic = lazy(() => import("./pages/SurveyPublic"));
const SurveyReport = lazy(() => import("./pages/SurveyReport"));
const HandoffTerm = lazy(() => import("./pages/HandoffTerm"));
const ScheduleVisual = lazy(() => import("./pages/ScheduleVisual"));
const HandoffPublic = lazy(() => import("./pages/HandoffPublic"));
const StandaloneTermPublic = lazy(() => import("./pages/StandaloneTermPublic"));
const BillingRequests = lazy(() => import("./pages/BillingRequests"));
const Notes = lazy(() => import("./pages/Notes"));
const SelectWorkspace = lazy(() => import("./pages/SelectWorkspace"));
const Settings = lazy(() => import("./pages/Settings"));
const Admin = lazy(() => import("./pages/Admin"));
const SurveyBankEditor = lazy(() => import("./pages/SurveyBankEditor"));
const Index = lazy(() => import("./pages/Index"));
const Article = lazy(() => import("./pages/Article"));
const Clients = lazy(() => import("./pages/Clients"));
const ClientDetail = lazy(() => import("./pages/ClientDetail"));
const CommercialAssessments = lazy(() => import("./pages/CommercialAssessments"));
const CommercialAssessmentForm = lazy(() => import("./pages/CommercialAssessmentForm"));
const CommercialAssessmentReport = lazy(() => import("./pages/CommercialAssessmentReport"));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Never refetch just because the tab regained focus — it wiped in-progress edits.
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
      staleTime: 30_000,
    },
  },
});

const PageLoading = () => (
  <div
    className="grid min-h-screen place-items-center bg-background px-4 text-sm text-muted-foreground"
    role="status"
    aria-live="polite"
  >
    Carregando página…
  </div>
);

const AuthenticatedCommandPalette = () => {
  const { user } = useAuth();
  if (!user) return null;
  return (
    <Suspense fallback={null}>
      <CommandPalette />
    </Suspense>
  );
};

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Sonner position="top-right" />
      <BrowserRouter>
        <AuthProvider>
          <WorkspaceProvider>
            <AuthenticatedCommandPalette />
            <ErrorBoundary>
            <Suspense fallback={<PageLoading />}>
              <Routes>
                <Route path="/auth" element={<Auth />} />
                <Route path="/redefinir-senha" element={<ResetPassword />} />
                <Route path="/aceite/:id" element={<GuestAccept />} />
                <Route path="/cancelamento/:token" element={<CancellationTermPublic />} />
                <Route path="/c/:token" element={<SchedulePublic />} />
                <Route path="/assinatura/:token" element={<SignatureLinkPublic />} />
                <Route path="/q/:token" element={<SurveyPublic />} />
                <Route path="/levantamentos/:id/relatorio" element={<ProtectedRoute><SurveyReport /></ProtectedRoute>} />
                <Route path="/t/:token" element={<HandoffPublic />} />
                <Route path="/termo-avulso/:token" element={<StandaloneTermPublic />} />
                <Route path="/selecionar-base" element={<ProtectedRoute requireWorkspace={false}><SelectWorkspace /></ProtectedRoute>} />
                <Route path="/configuracoes" element={<ProtectedRoute><Settings /></ProtectedRoute>} />
                <Route path="/admin" element={<ProtectedRoute><Admin /></ProtectedRoute>} />
                <Route path="/admin/levantamento-padrao" element={<ProtectedRoute><SurveyBankEditor /></ProtectedRoute>} />
                <Route path="/" element={<ProtectedRoute><HomeExperimental /></ProtectedRoute>} />
                <Route path="/inicio-classico" element={<ProtectedRoute><Home /></ProtectedRoute>} />
                <Route path="/inicio-experimental" element={<ProtectedRoute><HomeExperimental /></ProtectedRoute>} />
                <Route path="/blog" element={<ProtectedRoute><Index /></ProtectedRoute>} />
                <Route path="/blog/:slug" element={<ProtectedRoute><Article /></ProtectedRoute>} />
                <Route path="/agenda" element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
                <Route path="/relatorios" element={<ProtectedRoute><Reports /></ProtectedRoute>} />
                <Route path="/implantacoes" element={<ProtectedRoute><Implantacoes /></ProtectedRoute>} />
                <Route path="/implantacoes/perdidas" element={<ProtectedRoute><EmpresasPerdidas /></ProtectedRoute>} />
                <Route path="/treinamento/:id" element={<ProtectedRoute><TrainingDetail /></ProtectedRoute>} />
                <Route path="/treinamento/:id/termo" element={<ProtectedRoute><TrainingTerm /></ProtectedRoute>} />
                <Route path="/agenda/imprimir" element={<ProtectedRoute><PrintAgenda /></ProtectedRoute>} />
                <Route path="/cronogramas" element={<ProtectedRoute><Schedules /></ProtectedRoute>} />
                <Route path="/cronogramas/novo" element={<ProtectedRoute><ScheduleNew /></ProtectedRoute>} />
                <Route path="/cronogramas/:id" element={<ProtectedRoute><ScheduleEditor /></ProtectedRoute>} />
                <Route path="/cronogramas/:id/imprimir" element={<ProtectedRoute><SchedulePrint /></ProtectedRoute>} />
                <Route path="/cronogramas/:id/visualizar" element={<ProtectedRoute><ScheduleVisual /></ProtectedRoute>} />
                <Route path="/cronogramas/:id/termo" element={<ProtectedRoute><HandoffTerm /></ProtectedRoute>} />
                <Route path="/clientes" element={<ProtectedRoute><Clients /></ProtectedRoute>} />
                <Route path="/clientes/:id" element={<ProtectedRoute><ClientDetail /></ProtectedRoute>} />
                <Route path="/levantamento-comercial" element={<ProtectedRoute><CommercialAssessments /></ProtectedRoute>} />
                <Route path="/levantamento-comercial/novo" element={<ProtectedRoute><CommercialAssessmentForm /></ProtectedRoute>} />
                <Route path="/levantamento-comercial/:id/relatorio" element={<ProtectedRoute><CommercialAssessmentReport /></ProtectedRoute>} />
                <Route path="/levantamento-comercial/:id" element={<ProtectedRoute><CommercialAssessmentForm /></ProtectedRoute>} />
                <Route path="/cobrar" element={<ProtectedRoute><BillingRequests /></ProtectedRoute>} />
                <Route path="/anotacoes" element={<ProtectedRoute><Notes /></ProtectedRoute>} />
                <Route path="*" element={<NotFound />} />
              </Routes>
            </Suspense>
            </ErrorBoundary>
          </WorkspaceProvider>
        </AuthProvider>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
