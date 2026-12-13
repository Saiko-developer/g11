import { StrictMode, startTransition } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import { StartClient } from "@tanstack/react-start/client";
import { RouterProvider } from "@tanstack/react-router";
import { getRouter } from "./router";

startTransition(() => {
  if (document.documentElement.hasAttribute("data-academy-offline-shell")) {
    createRoot(document).render(
      <StrictMode>
        <RouterProvider router={getRouter()} />
      </StrictMode>,
    );
  } else {
    hydrateRoot(
      document,
      <StrictMode>
        <StartClient />
      </StrictMode>,
    );
  }
});
