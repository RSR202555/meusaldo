import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { BrowserRouter } from "react-router"
import { Toaster } from "sonner"
import { App } from "./app"
import { ConfirmProvider } from "./components/shared/confirm"
import { UpdatePrompt } from "./components/shared/update-prompt"
import { TooltipProvider } from "./components/ui/tooltip"
import { AuthProvider } from "./features/auth/auth-context"
import { SetupPage } from "./features/auth/pages"
import { isConfigured } from "./lib/supabase"
import "./index.css"

const client = new QueryClient({ defaultOptions: { queries: { staleTime: 60_000, retry: 1 } } })

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={client}>
      <BrowserRouter>
        <TooltipProvider>
          <ConfirmProvider>{isConfigured ? <AuthProvider><App /></AuthProvider> : <SetupPage />}</ConfirmProvider>
        </TooltipProvider>
        <UpdatePrompt />
        <Toaster theme="dark" position="top-center" toastOptions={{ style: { background: "var(--card)", border: "1px solid var(--border)", color: "var(--foreground)" } }} />
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
)
