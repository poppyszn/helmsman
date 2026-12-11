import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter } from "react-router-dom";
import App from "./App";
import { MotionConfig } from "motion/react";
import "./index.css";

// Set the theme before the first paint (the CSP forbids an inline script in index.html).
try {
  const t = localStorage.getItem("helmsman.theme");
  document.documentElement.dataset.theme = t === "light" || t === "dark" ? t : window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
} catch {
  document.documentElement.dataset.theme = "dark";
}

const queryClient = new QueryClient();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      {/* reducedMotion="user": with the system setting on, every spring becomes an instant swap. */}
      <MotionConfig reducedMotion="user">
        <BrowserRouter>
          <App />
        </BrowserRouter>
      </MotionConfig>
    </QueryClientProvider>
  </StrictMode>,
);
