import { lazy, Suspense, type ReactNode } from "react";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import Layout from "./components/Layout";
import Login from "./pages/Login";
import MfaChallengeScreen from "./components/MfaChallengeScreen";
import { AuthProvider, useAuth } from "./hooks/useAuth";
import { useInactivityLogout } from "./hooks/useInactivityLogout";
import { CadastroModalProvider } from "./contexts/CadastroModalContext";
import { Loader2 } from "lucide-react";

const Dashboard = lazy(() => import("./pages/Dashboard"));
const Produtos = lazy(() => import("./pages/Produtos"));
const Clientes = lazy(() => import("./pages/Clientes"));
const Orcamentos = lazy(() => import("./pages/Orcamentos"));
const Vendas = lazy(() => import("./pages/Vendas"));
const EspecialistaPecas = lazy(() => import("./pages/EspecialistaPecas"));
const Financeiro = lazy(() => import("./pages/Financeiro"));
const ImportarNFe = lazy(() => import("./pages/ImportarNFe"));
const GestaoUsuarios = lazy(() => import("./pages/GestaoUsuarios"));
const Configuracoes = lazy(() => import("./pages/Configuracoes"));
const ConfiguracaoFiscal = lazy(() => import("./pages/ConfiguracaoFiscal"));
const ApiIntegracao = lazy(() => import("./pages/ApiIntegracao"));
const ResetPassword = lazy(() => import("./pages/ResetPassword"));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
      staleTime: 1000 * 60 * 5,
    },
  },
});

function PageLoader({ fullScreen = false }: { fullScreen?: boolean }) {
  return (
    <div
      className={fullScreen ? "min-h-screen flex items-center justify-center" : "min-h-[50vh] flex items-center justify-center"}
      style={fullScreen ? { background: "hsl(var(--sidebar-background))" } : undefined}
    >
      <Loader2 className="h-8 w-8 animate-spin text-primary" />
    </div>
  );
}

export function AdminRoute({ children }: { children: ReactNode }) {
  const { role } = useAuth();
  return role === "admin" ? <>{children}</> : <Navigate to="/" replace />;
}

function AppRoutes() {
  const { user, loading, mfaRequired, completeMfa } = useAuth();
  useInactivityLogout({ enabled: Boolean(user) });

  if (loading) {
    return <PageLoader fullScreen />;
  }

  if (!user) {
    return (
      <Suspense fallback={<PageLoader fullScreen />}>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="*" element={<Navigate to="/login" replace />} />
        </Routes>
      </Suspense>
    );
  }

  if (mfaRequired) {
    return <MfaChallengeScreen onVerified={completeMfa} />;
  }

  return (
    <Layout>
      <Suspense fallback={<PageLoader />}>
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/produtos" element={<Produtos />} />
          <Route path="/clientes" element={<Clientes />} />
          <Route path="/orcamentos" element={<Orcamentos />} />
          <Route path="/vendas" element={<Vendas />} />
          <Route path="/especialista-pecas" element={<EspecialistaPecas />} />
          <Route path="/financeiro" element={<Financeiro />} />
          <Route path="/importar-nfe" element={<ImportarNFe />} />
          <Route path="/historico-nfe" element={<ImportarNFe defaultTab="historico" />} />
          <Route path="/usuarios" element={<AdminRoute><GestaoUsuarios /></AdminRoute>} />
          <Route path="/configuracoes" element={<Configuracoes />} />
          <Route path="/configuracao-fiscal" element={<AdminRoute><ConfiguracaoFiscal /></AdminRoute>} />
          <Route path="/integracao-api" element={<AdminRoute><ApiIntegracao /></AdminRoute>} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/login" element={<Navigate to="/" replace />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </Layout>
  );
}

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <AuthProvider>
          <CadastroModalProvider>
            <AppRoutes />
          </CadastroModalProvider>
        </AuthProvider>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
