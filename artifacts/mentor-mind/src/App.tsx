import { Switch, Route, Router as WouterRouter } from "wouter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Layout } from "@/components/layout";

import Home from "@/pages/home";
import MentorNew from "@/pages/mentor-new";
import MentorDetail from "@/pages/mentor-detail";
import MentorIngest from "@/pages/mentor-ingest";
import Conversation from "@/pages/conversation";
import NotFound from "@/pages/not-found";

const queryClient = new QueryClient();

function Router() {
  return (
    <Layout>
      <Switch>
        <Route path="/" component={Home} />
        <Route path="/mentors/new" component={MentorNew} />
        <Route path="/mentors/:id" component={MentorDetail} />
        <Route path="/mentors/:id/ingest" component={MentorIngest} />
        <Route path="/conversations/:id" component={Conversation} />
        <Route component={NotFound} />
      </Switch>
    </Layout>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
          <Router />
        </WouterRouter>
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
