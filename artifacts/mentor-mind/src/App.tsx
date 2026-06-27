import { useRef, useEffect } from "react";
import { ClerkProvider, SignIn, SignUp, Show } from "@clerk/react";
import { publishableKeyFromHost } from "@clerk/react/internal";
import { dark } from "@clerk/themes";
import { Switch, Route, useLocation, Router as WouterRouter, Redirect } from "wouter";
import { QueryClient, QueryClientProvider, useQueryClient } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Layout } from "@/components/layout";
import { useClerk } from "@clerk/react";

import Home from "@/pages/home";
import Ingest from "@/pages/ingest";
import Conversation from "@/pages/conversation";
import NotFound from "@/pages/not-found";
import Landing from "@/pages/landing";
import Admin from "@/pages/admin";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Exponential backoff gives Clerk's silent token refresh (1-3s) time to complete
      // before retrying a 401. Default is 3 retries; keep that.
      retryDelay: (attemptIndex) => Math.min(1000 * 2 ** attemptIndex, 10000),
    },
  },
});

const clerkPubKey = publishableKeyFromHost(
  window.location.hostname,
  import.meta.env.VITE_CLERK_PUBLISHABLE_KEY,
);

const clerkProxyUrl = import.meta.env.VITE_CLERK_PROXY_URL;

const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");

function stripBase(path: string): string {
  return basePath && path.startsWith(basePath)
    ? path.slice(basePath.length) || "/"
    : path;
}

if (!clerkPubKey) {
  throw new Error("Missing VITE_CLERK_PUBLISHABLE_KEY");
}

const clerkAppearance = {
  baseTheme: dark,
  cssLayerName: "clerk",
  options: {
    logoPlacement: "inside" as const,
    logoLinkUrl: basePath || "/",
    logoImageUrl: `${window.location.origin}${basePath}/logo.svg`,
  },
  variables: {
    colorPrimary: "hsl(35, 35%, 45%)",
    colorForeground: "hsl(40, 20%, 80%)",
    colorMutedForeground: "hsl(40, 10%, 55%)",
    colorDanger: "hsl(0, 40%, 35%)",
    colorBackground: "hsl(24, 15%, 9%)",
    colorInput: "hsl(24, 10%, 20%)",
    colorInputForeground: "hsl(40, 20%, 80%)",
    colorNeutral: "hsl(24, 10%, 20%)",
    fontFamily: "Inter, sans-serif",
    borderRadius: "0.25rem",
  },
  elements: {
    rootBox: "w-full flex justify-center",
    cardBox: "rounded-xl w-[440px] max-w-full overflow-hidden border border-[hsl(24,10%,20%)] bg-[hsl(24,12%,11%)]",
    card: "!shadow-none !border-0 !bg-transparent !rounded-none",
    footer: "!shadow-none !border-0 !bg-transparent !rounded-none",
    headerTitle: "text-[hsl(40,20%,80%)] font-serif",
    headerSubtitle: "text-[hsl(40,10%,55%)]",
    socialButtonsBlockButtonText: "text-[hsl(40,20%,80%)]",
    formFieldLabel: "text-[hsl(40,20%,80%)]",
    footerActionLink: "text-[hsl(35,35%,55%)] hover:text-[hsl(35,35%,65%)]",
    footerActionText: "text-[hsl(40,10%,55%)]",
    dividerText: "text-[hsl(40,10%,55%)]",
    identityPreviewEditButton: "text-[hsl(35,35%,55%)]",
    formFieldSuccessText: "text-[hsl(120,30%,50%)]",
    alertText: "text-[hsl(40,20%,80%)]",
    logoBox: "flex justify-center",
    logoImage: "h-8 w-auto",
    socialButtonsBlockButton: "border-[hsl(24,10%,25%)] bg-[hsl(24,15%,13%)] hover:bg-[hsl(24,15%,16%)]",
    formButtonPrimary: "bg-[hsl(35,35%,45%)] hover:bg-[hsl(35,35%,50%)] text-[hsl(24,20%,10%)]",
    formFieldInput: "bg-[hsl(24,10%,15%)] border-[hsl(24,10%,25%)] text-[hsl(40,20%,80%)]",
    footerAction: "border-t border-[hsl(24,10%,20%)]",
    dividerLine: "bg-[hsl(24,10%,20%)]",
    alert: "border-[hsl(24,10%,25%)]",
    otpCodeFieldInput: "border-[hsl(24,10%,25%)] bg-[hsl(24,10%,15%)]",
    formFieldRow: "",
    main: "",
  },
};

function SignInPage() {
  return (
    <div className="flex min-h-[100dvh] items-center justify-center bg-background px-4">
      <SignIn routing="path" path={`${basePath}/sign-in`} signUpUrl={`${basePath}/sign-up`} />
    </div>
  );
}

function SignUpPage() {
  return (
    <div className="flex min-h-[100dvh] items-center justify-center bg-background px-4">
      <SignUp routing="path" path={`${basePath}/sign-up`} signInUrl={`${basePath}/sign-in`} />
    </div>
  );
}

function HomeRedirect() {
  return (
    <>
      <Show when="signed-in">
        <Redirect to="/app" />
      </Show>
      <Show when="signed-out">
        <Landing />
      </Show>
    </>
  );
}

function ProtectedApp() {
  return (
    <>
      <Show when="signed-in">
        <Layout>
          <Switch>
            <Route path="/app" component={Home} />
            <Route path="/ingest" component={Ingest} />
            <Route path="/conversations/:id" component={Conversation} />
            <Route component={NotFound} />
          </Switch>
        </Layout>
      </Show>
      <Show when="signed-out">
        <Redirect to="/" />
      </Show>
    </>
  );
}

function AdminRoute() {
  return (
    <>
      <Show when="signed-in">
        <Admin />
      </Show>
      <Show when="signed-out">
        <Redirect to="/" />
      </Show>
    </>
  );
}

function ClerkQueryClientCacheInvalidator() {
  const { addListener } = useClerk();
  const qc = useQueryClient();
  const prevUserIdRef = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    const unsubscribe = addListener(({ user }) => {
      const userId = user?.id ?? null;
      if (prevUserIdRef.current !== undefined && prevUserIdRef.current !== userId) {
        // User signed in or out — clear everything
        qc.clear();
      } else if (userId) {
        // Auth event fired while user is still signed in (e.g. silent token refresh).
        // Retry any queries that failed with a 401 so they pick up the fresh token.
        void qc.refetchQueries({
          predicate: (query) => query.state.status === "error",
        });
      }
      prevUserIdRef.current = userId;
    });
    return unsubscribe;
  }, [addListener, qc]);

  return null;
}

function ClerkProviderWithRoutes() {
  const [, setLocation] = useLocation();

  return (
    <ClerkProvider
      publishableKey={clerkPubKey}
      proxyUrl={clerkProxyUrl}
      appearance={clerkAppearance}
      signInUrl={`${basePath}/sign-in`}
      signUpUrl={`${basePath}/sign-up`}
      localization={{
        signIn: {
          start: {
            title: "Welcome back",
            subtitle: "Sign in to your knowledge base",
          },
        },
        signUp: {
          start: {
            title: "Create your account",
            subtitle: "Start building your knowledge base",
          },
        },
      }}
      routerPush={(to) => setLocation(stripBase(to))}
      routerReplace={(to) => setLocation(stripBase(to), { replace: true })}
    >
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <ClerkQueryClientCacheInvalidator />
          <Switch>
            <Route path="/" component={HomeRedirect} />
            <Route path="/sign-in/*?" component={SignInPage} />
            <Route path="/sign-up/*?" component={SignUpPage} />
            <Route path="/admin" component={AdminRoute} />
            <Route path="/app" component={ProtectedApp} />
            <Route path="/ingest" component={ProtectedApp} />
            <Route path="/conversations/:id" component={ProtectedApp} />
            <Route component={NotFound} />
          </Switch>
          <Toaster />
        </TooltipProvider>
      </QueryClientProvider>
    </ClerkProvider>
  );
}

function App() {
  return (
    <WouterRouter base={basePath}>
      <ClerkProviderWithRoutes />
    </WouterRouter>
  );
}

export default App;
