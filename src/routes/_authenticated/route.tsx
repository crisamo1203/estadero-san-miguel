import { createFileRoute, Link, Outlet, redirect, useNavigate } from "@tanstack/react-router";
import { ShoppingCart, Package, PackagePlus, BarChart3, LogOut, Users } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async () => {
    const { data } = await supabase.auth.getUser();
    if (!data.user) throw redirect({ to: "/auth" });
    const [{ data: roles }, { data: acceso }] = await Promise.all([
      supabase.from("user_roles").select("role").eq("user_id", data.user.id),
      supabase.rpc("has_any_role", { _user_id: data.user.id }),
    ]);
    const set = new Set((roles ?? []).map((r) => r.role));
    return { user: data.user, isStaff: acceso === true, isAdmin: acceso === true && set.has("admin") };
  },
  component: Layout,
});

const tabs = [
  { to: "/pos", label: "POS", icon: ShoppingCart },
  { to: "/inventario", label: "Inventario", icon: Package },
  { to: "/compras", label: "Compras", icon: PackagePlus },
  { to: "/cierre", label: "Balance", icon: BarChart3 },
] as const;

function Layout() {
  const { user, isStaff, isAdmin } = Route.useRouteContext();
  const qc = useQueryClient();
  const nav = useNavigate();
  async function salir() {
    await qc.cancelQueries();
    qc.clear();
    await supabase.auth.signOut();
    nav({ to: "/auth", replace: true });
  }
  return (
    <div className="min-h-dvh pb-24 md:pb-8">
      <header className="sticky top-0 z-20 border-b bg-background/90 backdrop-blur">
        <div className="mx-auto flex max-w-lg items-center justify-between gap-3 px-4 py-3 md:max-w-6xl md:px-6">
          <div className="min-w-0">
            <h1 className="truncate text-lg font-extrabold md:text-xl">Estadero San Miguel</h1>
            <p className="truncate text-xs text-muted-foreground">
              {user.email?.replace("@estadero.local", "")}{isAdmin ? " · Dueño" : " · Empleado"}
            </p>
          </div>

          {isStaff && (
            <nav className="hidden items-center gap-1 md:flex">
              {tabs.map((t) => (
                <Link
                  key={t.to}
                  to={t.to}
                  className="flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-bold text-muted-foreground transition hover:bg-secondary hover:text-foreground"
                  activeProps={{ className: "bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground" }}
                >
                  <t.icon className="h-4 w-4" />
                  {t.label}
                </Link>
              ))}
            </nav>
          )}

          <div className="flex shrink-0 gap-2">
            {isAdmin && (
              <Link
                to="/personal"
                aria-label="Personal"
                className="flex h-11 items-center gap-1.5 rounded-full bg-secondary px-3.5 text-sm font-bold transition hover:bg-accent"
              >
                <Users className="h-4 w-4" />
                <span className="hidden lg:inline">Personal</span>
              </Link>
            )}
            <button
              onClick={salir}
              aria-label="Cerrar sesión"
              className="flex h-11 items-center gap-1.5 rounded-full bg-secondary px-3.5 text-sm font-bold transition hover:bg-accent"
            >
              <LogOut className="h-4 w-4" />
              <span className="hidden lg:inline">Salir</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-lg md:max-w-6xl md:px-6 md:pt-2">
        {isStaff ? (
          <Outlet />
        ) : (
          <div className="p-6 text-center">
            <h2 className="mt-10 text-2xl font-extrabold">Sin acceso</h2>
            <p className="mt-2 text-muted-foreground">Tu usuario no tiene acceso. Habla con el dueño.</p>
          </div>
        )}
      </main>

      {isStaff && (
        <nav className="pb-safe fixed inset-x-0 bottom-0 z-30 border-t bg-card md:hidden">
          <div className="mx-auto grid max-w-lg grid-cols-4">
            {tabs.map((t) => (
              <Link
                key={t.to}
                to={t.to}
                className="flex flex-col items-center gap-1 py-2.5 text-xs font-medium text-muted-foreground"
                activeProps={{ className: "text-primary" }}
              >
                <t.icon className="h-6 w-6" />
                {t.label}
              </Link>
            ))}
          </div>
        </nav>
      )}
    </div>
  );
}
