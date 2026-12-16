import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router";
import { Toaster } from "sonner";
import App from "./App";
import { TooltipProvider } from "./components/ui/tooltip";
import "./index.css";
import { ApiError } from "./lib/api";
import { qk } from "./lib/queries";

// A 401 from any API call means the session ended: refetch /me so the guard sends the user to /login.
// Skip it when /me is already loading or already answered 401 (a signed-out visitor gets several 401s at once).
const on401 = (error: unknown) => {
  if (!(error instanceof ApiError && error.status === 401)) return;
  const me = queryClient.getQueryState(qk.me);
  if (me?.fetchStatus === "fetching" || (me?.error instanceof ApiError && me.error.status === 401)) return;
  void queryClient.invalidateQueries({ queryKey: qk.me });
};
const queryClient: QueryClient = new QueryClient({
  queryCache: new QueryCache({ onError: on401 }),
  mutationCache: new MutationCache({ onError: on401 }),
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      refetchOnWindowFocus: true,
      retry: (count, error) => !(error instanceof ApiError && error.status >= 400 && error.status < 500) && count < 2,
    },
  },
});

// Routes live at the root of the app host (app.<domain>/forms, /auth/callback, /r/<token>): the Worker serves
// the SPA shell for every path and only the built assets sit under /_app/ (Vite `base`). So no basename here.
const PHONE = typeof window !== "undefined" && window.matchMedia("(max-width: 639px)").matches;

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <BrowserRouter>
          <App />
        </BrowserRouter>
      </TooltipProvider>
      {/* Calm toasts (polish audit P0-1): dark obsidian, soft icons, no rich colours; bottom-right on desktop,
          top-centre on phones (thumb-free, clear of the notch). */}
      <Toaster
        theme="dark"
        position={PHONE ? "top-center" : "bottom-right"}
        mobileOffset={{ top: "calc(env(safe-area-inset-top, 0px) + 12px)" }}
        visibleToasts={3}
        toastOptions={{
          classNames: {
            toast: "!rounded-[10px] !border !border-white/[0.08] !bg-obsidian !text-paper !shadow-[0_8px_24px_rgb(0_0_0/0.45)] !font-[510] !text-[13.5px]",
            description: "!text-fog",
            success: "[&_[data-icon]]:!text-soft-lime",
            error: "[&_[data-icon]]:!text-soft-red",
            warning: "[&_[data-icon]]:!text-soft-amber",
            info: "[&_[data-icon]]:!text-fog",
            closeButton: "!border-white/[0.08] !bg-obsidian !text-fog hover:!text-paper",
          },
        }}
      />
    </QueryClientProvider>
  </StrictMode>,
);
