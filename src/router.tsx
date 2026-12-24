import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";
import { clearSignInDestination, rememberSignInDestination } from "./lib/auth-destination";

export const getRouter = () => {
  // One client per request: a module-level QueryClient leaks cached data between SSR requests.
  const queryClient = new QueryClient();

  const router = createRouter({
    routeTree,
    context: { queryClient },
    scrollRestoration: true,
    // Lets Query own freshness; set caching defaults on the QueryClient, not the router.
    defaultPreloadStaleTime: 0,
  });

  // Record the destination before the managed gate redirects; do not change its access checks.
  router.subscribe("onBeforeLoad", ({ toLocation }) => {
    if (typeof window !== "undefined") {
      try { rememberSignInDestination(toLocation.pathname, window.sessionStorage); } catch { /* Storage may be blocked. */ }
    }
  });
  router.subscribe("onResolved", ({ toLocation }) => {
    if (toLocation.pathname === "/admin" && typeof window !== "undefined") {
      try { clearSignInDestination(window.sessionStorage); } catch { /* Optional navigation hint. */ }
    }
  });
  return router;
};
