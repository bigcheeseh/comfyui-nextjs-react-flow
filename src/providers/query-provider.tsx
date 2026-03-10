/**
 * TanStack React Query Provider
 *
 * Wraps the application with a QueryClientProvider so that
 * `useQuery`, `useMutation`, etc. are available in all
 * client components.
 */
"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";

interface Props {
  children: ReactNode;
}

export function QueryProvider({ children }: Props) {
  // Create a new QueryClient per session to avoid sharing
  // cache between server-rendered requests.
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            // Avoid refetching when window regains focus during dev
            refetchOnWindowFocus: false,
            retry: 1,
          },
        },
      })
  );

  return (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
}
