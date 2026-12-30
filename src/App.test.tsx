import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import type { UserRole } from "@/types";

const mockRoleRef: { current: UserRole } = { current: "admin" };

vi.mock("@/hooks/useAuth", () => ({
  AuthProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  useAuth: () => ({ role: mockRoleRef.current }),
}));

import { AdminRoute } from "@/App";

describe("AdminRoute", () => {
  beforeEach(() => {
    mockRoleRef.current = "admin";
  });

  const renderProtected = () =>
    render(
      <MemoryRouter initialEntries={["/configuracao-fiscal"]}>
        <Routes>
          <Route path="/" element={<div>Inicio</div>} />
          <Route
            path="/configuracao-fiscal"
            element={
              <AdminRoute>
                <div>Configuracao Fiscal Protegida</div>
              </AdminRoute>
            }
          />
        </Routes>
      </MemoryRouter>,
    );

  it("permite acesso quando o usuário é admin", () => {
    mockRoleRef.current = "admin";
    renderProtected();
    expect(screen.getByText("Configuracao Fiscal Protegida")).toBeInTheDocument();
  });

  it("redireciona para / quando o usuário não é admin (vendedor, caixa, estoque)", () => {
    for (const papel of ["vendedor", "caixa", "estoque"] as const) {
      mockRoleRef.current = papel;
      const { unmount } = renderProtected();
      expect(screen.queryByText("Configuracao Fiscal Protegida")).not.toBeInTheDocument();
      expect(screen.getByText("Inicio")).toBeInTheDocument();
      unmount();
    }
  });
});
