import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router";
import { AuthProvider } from "@/contexts/AuthContext";
import { useAuthStore } from "@/store/authStore";
import { Button } from "./button";

afterEach(() => {
  cleanup();
  useAuthStore.setState({ user: null });
});

describe("Button permission guard", () => {
  it("disables write actions when the user has read-only access", () => {
    useAuthStore.setState({
      user: {
        _id: "user-1",
        name: "Reader",
        email: "reader@example.test",
        role: "user",
        permissions: ["products:read"],
      },
    });

    render(
      <AuthProvider>
        <Button permission="products:create">Create product</Button>
      </AuthProvider>,
    );

    expect((screen.getByRole("button", { name: "Create product" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("keeps explicitly granted actions enabled", () => {
    useAuthStore.setState({
      user: {
        _id: "user-2",
        name: "Editor",
        email: "editor@example.test",
        role: "user",
        permissions: ["products:create"],
      },
    });

    render(
      <AuthProvider>
        <Button permission="products:create">Create product</Button>
      </AuthProvider>,
    );

    expect((screen.getByRole("button", { name: "Create product" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("blocks unauthorized clicks on asChild links", () => {
    const onClick = vi.fn();
    useAuthStore.setState({
      user: {
        _id: "user-3",
        name: "Reader",
        email: "reader@example.test",
        role: "user",
        permissions: ["products:read"],
      },
    });

    render(
      <AuthProvider>
        <MemoryRouter>
          <Button asChild permission="products:create">
            <a href="/products/new" onClick={onClick}>Create product</a>
          </Button>
        </MemoryRouter>
      </AuthProvider>,
    );

    const link = screen.getByRole("link", { name: "Create product" });
    expect(link.getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(link);
    expect(onClick).not.toHaveBeenCalled();
  });
});
