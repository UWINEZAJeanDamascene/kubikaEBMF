import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import PharmacyTillRoute from "./PharmacyTillRoute";

const { mockAuth } = vi.hoisted(() => ({
  mockAuth: {
    binding: null as { register: { id: string } } | null,
    session: null as { status: string } | null,
    sessionToken: null as string | null,
  },
}));

vi.mock("@/app/pos-auth/PosAuthProvider", () => ({
  usePosAuth: () => mockAuth,
}));
vi.mock("@/app/layout/Layout", () => ({
  Layout: ({ children }: { children: React.ReactNode }) => <div data-testid="app-layout">{children}</div>,
}));
vi.mock("@/app/pos-auth/PosTillLayout", () => ({
  PosTillLayout: ({ children }: { children: React.ReactNode }) => <div data-testid="pos-till-layout">{children}</div>,
}));
vi.mock("./PharmacyTillPage", () => ({
  default: () => <div data-testid="pharmacy-till-page">Pharmacy register session required</div>,
}));

describe("Pharmacy Till route chrome", () => {
  afterEach(() => {
    cleanup();
    mockAuth.binding = null;
    mockAuth.session = null;
    mockAuth.sessionToken = null;
  });

  it("shows only the Pharmacy Till page when a register session is required", () => {
    render(<PharmacyTillRoute />);

    expect(screen.getByTestId("pharmacy-till-page")).toBeTruthy();
    expect(screen.queryByTestId("app-layout")).toBeNull();
    expect(screen.queryByTestId("pos-till-layout")).toBeNull();
  });

  it("keeps the app and embedded Till shells for an active Pharmacy session", () => {
    mockAuth.binding = { register: { id: "pharmacy-register" } };
    mockAuth.session = { status: "active" };
    mockAuth.sessionToken = "session-token";

    render(<PharmacyTillRoute />);

    expect(screen.getByTestId("app-layout")).toBeTruthy();
    expect(screen.getByTestId("pos-till-layout")).toBeTruthy();
    expect(screen.getByTestId("pharmacy-till-page")).toBeTruthy();
  });
});
