import { OfflineTextbookPreparation } from "@/components/OfflineTextbookDownload";
import { LessonCompletionProvider } from "@/lib/lessonCompletion";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";

import appCss from "../styles.css?url";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { LanguageProvider } from "../lib/i18n";
import { AuthGate } from "@/components/AuthGate";
import { StudyAutomationRunner } from "@/components/grade12/StudyAutomation";
import { GlobalCompanion } from "@/components/grade12/Grade12Companion";
import { MobileBottomNav } from "@/components/MobileBottomNav";
import { Toaster } from "@/components/ui/sonner";
import { OfflineBanner } from "@/components/Offline";
import { AnnouncementBanner } from "@/components/Support";
import { registerAppServiceWorker } from "@/lib/registerSW";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          This page didn't load
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Something went wrong on our end. You can try refreshing or head back home.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Try again
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Go home
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
      { title: "Sayar Owl Academy — English Learning for Grade 10 Myanmar" },
      {
        name: "description",
        content:
          "Learn English with Sayar Owl, your patient AI tutor. Grammar lessons, sentence breakdowns, and Myanmar translations built for Grade 10 students.",
      },
      { name: "author", content: "Sayar Owl Academy" },
      { property: "og:title", content: "Sayar Owl Academy — English Learning Platform" },
      {
        property: "og:description",
        content:
          "Learn English with Sayar Owl — patient, simple explanations with Myanmar translation context.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:site", content: "@SayarOwlAcademy" },
      { name: "theme-color", content: "#0F172A" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-title", content: "Sayar Owl" },
      { name: "apple-mobile-web-app-status-bar-style", content: "black-translucent" },
    ],
    links: [
      {
        rel: "stylesheet",
        href: appCss,
      },
      { rel: "icon", type: "image/svg+xml", href: "/favicon.svg" },
      { rel: "manifest", href: "/manifest.webmanifest" },
      { rel: "apple-touch-icon", href: "/icon-180.png" },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <HeadContent />
        <script dangerouslySetInnerHTML={{ __html: "window.addEventListener('beforeinstallprompt',function(e){e.preventDefault();window.__academyInstallPrompt=e;});window.addEventListener('appinstalled',function(){window.__academyInstallPrompt=null;});" }} />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  useEffect(() => {
    registerAppServiceWorker();
  }, []);


  return (
    <QueryClientProvider client={queryClient}>
      <LanguageProvider>
        <AuthGate>
          <LessonCompletionProvider>
            <div className="pb-[calc(4rem+env(safe-area-inset-bottom))] md:pb-0 has-[>[data-tutor-shell]]:flex has-[>[data-tutor-shell]]:h-dvh has-[>[data-tutor-shell]]:flex-col has-[>[data-tutor-shell]]:overflow-hidden has-[>[data-tutor-shell]]:pb-0">
              <OfflineTextbookPreparation />
              <OfflineBanner />
              <AnnouncementBanner />
              <Outlet />
              <Toaster richColors position="top-center" />
            </div>
            <MobileBottomNav />
            <GlobalCompanion />
            <StudyAutomationRunner />
          </LessonCompletionProvider>
        </AuthGate>
      </LanguageProvider>
    </QueryClientProvider>
  );
}
