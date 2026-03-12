/**
 * Integration tests for Dashboard publish/unpublish optimistic updates.
 *
 * Tests:
 *  1. Optimistic update works — button text changes immediately on click.
 *  2. If publish succeeds, the new state persists after refetch.
 *  3. If publish fails, the state rolls back to the original.
 */
import { render, screen, waitFor, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { vi, describe, it, expect, beforeEach, type Mock } from "vitest";

// ---------------------------------------------------------------------------
// Mocks — must be defined BEFORE the component import
// ---------------------------------------------------------------------------

// Mock next/image → plain <img>
vi.mock("next/image", () => ({
  __esModule: true,
  default: (props: Record<string, unknown>) => {
    const { fill, unoptimized, ...rest } = props;
    return <img {...rest} />;
  },
}));

// Mock next/link → plain <a>
vi.mock("next/link", () => ({
  __esModule: true,
  default: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));

// Mock next/navigation
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

// Mock Supabase client (for realtime subscriptions)
vi.mock("@/lib/supabase/client", () => ({
  createBrowserSupabaseClient: () => ({
    channel: () => ({
      on: function () { return this; },
      subscribe: vi.fn(),
    }),
    removeChannel: vi.fn(),
  }),
}));

// Mock IndexedDB storage
vi.mock("@/lib/storage/indexed-db", () => ({
  getLocalAsset: vi.fn().mockResolvedValue("data:image/png;base64,fakedata"),
}));

// Now import the component
import DashboardPage from "@/app/dashboard/page";
import type { AssetCard } from "@/lib/types/asset";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function createAsset(overrides: Partial<AssetCard> = {}): AssetCard {
  return {
    id: "asset-1",
    prompt: "A beautiful sunset",
    type: "image",
    generation_type: "text-to-image",
    status: "completed",
    s3_key: null,
    is_public: false,
    created_at: new Date().toISOString(),
    url: null,
    ...overrides,
  };
}

function createAssetsResponse(assets: AssetCard[]) {
  return {
    assets,
    total: assets.length,
    page: 1,
    limit: 12,
  };
}

/**
 * Helper to set up global.fetch mock with controllable publish/unpublish behavior.
 * Returns deferred promise controls so tests can resolve/reject at will.
 */
function setupFetchMock(options: {
  initialAsset: AssetCard;
  publishBehavior?: "succeed" | "fail";
  unpublishBehavior?: "succeed" | "fail";
}) {
  const { initialAsset, publishBehavior = "succeed", unpublishBehavior = "succeed" } = options;

  // Track how many times the assets list has been fetched
  // After a successful mutation, return the toggled version
  let mutationCompleted = false;

  const fetchMock = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const urlStr = typeof url === "string" ? url : url instanceof URL ? url.toString() : url.url;

    // GET /api/assets — list endpoint
    if (urlStr.includes("/api/assets?") || urlStr.includes("/api/assets/public")) {
      const asset = mutationCompleted
        ? { ...initialAsset, is_public: !initialAsset.is_public }
        : initialAsset;

      return new Response(JSON.stringify(createAssetsResponse([asset])), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    // POST /api/assets/:id/publish
    if (urlStr.includes("/publish") && init?.method === "POST") {
      if (publishBehavior === "fail") {
        return new Response(JSON.stringify({ error: "Safety check failed" }), {
          status: 400,
          headers: { "Content-Type": "application/json" },
        });
      }
      mutationCompleted = true;
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    // POST /api/assets/:id/unpublish
    if (urlStr.includes("/unpublish") && init?.method === "POST") {
      if (unpublishBehavior === "fail") {
        return new Response(JSON.stringify({ error: "Unpublish failed" }), {
          status: 400,
          headers: { "Content-Type": "application/json" },
        });
      }
      mutationCompleted = true;
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    // Default fallback
    return new Response(JSON.stringify({}), { status: 200 });
  });

  global.fetch = fetchMock as unknown as typeof fetch;
  return fetchMock;
}

function renderWithQueryClient(ui: React.ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });

  return render(
    <QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>
  );
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("Dashboard — Publish / Unpublish optimistic updates", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    // Suppress window.alert in tests
    vi.spyOn(window, "alert").mockImplementation(() => {});
  });

  it("optimistic update: button shows 'Published' immediately after clicking publish", async () => {
    const asset = createAsset({ is_public: false });
    setupFetchMock({ initialAsset: asset });

    renderWithQueryClient(<DashboardPage />);

    // Wait for initial data to load
    const publishButton = await screen.findByRole("button", { name: /publish to gallery/i });
    expect(publishButton).toBeInTheDocument();

    // Click publish
    await act(async () => {
      await userEvent.click(publishButton);
    });

    // Button should immediately show "Published" (optimistic update)
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /published/i })).toBeInTheDocument();
    });
  });

  it("publish success: 'Published' state persists after server confirms", async () => {
    const asset = createAsset({ is_public: false });
    setupFetchMock({ initialAsset: asset, publishBehavior: "succeed" });

    renderWithQueryClient(<DashboardPage />);

    // Wait for initial data
    const publishButton = await screen.findByRole("button", { name: /publish to gallery/i });

    // Click publish
    await act(async () => {
      await userEvent.click(publishButton);
    });

    // Wait for the full transition to complete (mutation + refetch)
    await waitFor(() => {
      const button = screen.getByRole("button", { name: /published/i });
      expect(button).toBeInTheDocument();
      // Button should no longer be disabled (transition completed)
      expect(button).not.toBeDisabled();
    });
  });

  it("publish failure: button rolls back to 'Publish to Gallery' after error", async () => {
    const asset = createAsset({ is_public: false });
    setupFetchMock({ initialAsset: asset, publishBehavior: "fail" });

    renderWithQueryClient(<DashboardPage />);

    // Wait for initial data
    const publishButton = await screen.findByRole("button", { name: /publish to gallery/i });

    // Click publish
    await act(async () => {
      await userEvent.click(publishButton);
    });

    // After failure, should roll back to "Publish to Gallery"
    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /publish to gallery/i })
      ).toBeInTheDocument();
    });

    // Alert should have been called with the error
    expect(window.alert).toHaveBeenCalledWith(
      expect.stringContaining("Safety check failed")
    );
  });

  it("optimistic update: button shows 'Publish to Gallery' immediately after clicking unpublish", async () => {
    const asset = createAsset({ is_public: true, s3_key: "public/user/asset/img.png", url: "https://example.com/img.png" });
    setupFetchMock({ initialAsset: asset });

    renderWithQueryClient(<DashboardPage />);

    // Wait for initial data — button should say "Published"
    const publishedButton = await screen.findByRole("button", { name: /published/i });
    expect(publishedButton).toBeInTheDocument();

    // Click to unpublish
    await act(async () => {
      await userEvent.click(publishedButton);
    });

    // Button should immediately show "Publish to Gallery" (optimistic update)
    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /publish to gallery/i })
      ).toBeInTheDocument();
    });
  });

  it("unpublish failure: button rolls back to 'Published' after error", async () => {
    const asset = createAsset({ is_public: true, s3_key: "public/user/asset/img.png", url: "https://example.com/img.png" });
    setupFetchMock({ initialAsset: asset, unpublishBehavior: "fail" });

    renderWithQueryClient(<DashboardPage />);

    // Wait for initial data
    const publishedButton = await screen.findByRole("button", { name: /published/i });

    // Click to unpublish
    await act(async () => {
      await userEvent.click(publishedButton);
    });

    // After failure, should roll back to "Published"
    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /published/i })
      ).toBeInTheDocument();
    });

    // Alert should have been called
    expect(window.alert).toHaveBeenCalled();
  });
});
