import { useEffect, useState } from "react";
import { NavLink, Outlet } from "react-router-dom";
import {
  Compass,
  LogOut,
  Package,
  PlugZap,
  Sparkles,
  User,
  UtensilsCrossed,
} from "lucide-react";
import { subscribeOrderEvents } from "../api/sse";
import { useAuthStore } from "../store/useAuthStore";
import { useCartStore } from "../store/useCartStore";
import { useOrderStore } from "../store/useOrderStore";
import { McpConnectModal } from "./McpConnectModal";

export function Layout() {
  const { user, logout } = useAuthStore();
  const fetchCart = useCartStore((s) => s.fetchCart);
  const { orders, fetchOrders, upsertOrder } = useOrderStore();
  const [mcpOpen, setMcpOpen] = useState(false);

  // Hydrate cart & orders and subscribe to G3 live SSE order updates globally
  useEffect(() => {
    void fetchCart();
    void fetchOrders();
    const unsub = subscribeOrderEvents((order) => {
      upsertOrder(order);
    });
    return unsub;
  }, [fetchCart, fetchOrders, upsertOrder]);

  const activeCount = orders.filter((o) =>
    ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY"].includes(o.status)
  ).length;

  const navClass = ({ isActive }: { isActive: boolean }) =>
    `inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-sm font-medium transition ${
      isActive
        ? "bg-twiggy-soft text-twiggy-dark font-semibold"
        : "text-stone-600 hover:bg-stone-100 hover:text-stone-900"
    }`;

  return (
    <div className="flex h-screen flex-col bg-[#faf8f5]">
      <header className="shrink-0 border-b border-stone-200/80 bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex h-15 max-w-7xl items-center justify-between gap-3 px-4">
          <div className="flex items-center gap-5">
            <NavLink to="/" className="flex items-center gap-2">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-twiggy text-white shadow-sm">
                <UtensilsCrossed className="h-5 w-5" />
              </span>
              <div className="leading-tight">
                <span className="block text-sm font-extrabold tracking-tight text-stone-900">
                  Twiggy Genie
                </span>
                <span className="hidden text-[10px] font-medium text-stone-400 sm:block">
                  MCP-powered food agent
                </span>
              </div>
            </NavLink>

            <nav className="hidden items-center gap-1 md:flex">
              <NavLink to="/" end className={navClass}>
                <Sparkles className="h-4 w-4" />
                Genie
              </NavLink>
              <NavLink to="/explore" className={navClass}>
                <Compass className="h-4 w-4" />
                Explore
              </NavLink>
              <NavLink to="/orders" className={navClass}>
                <Package className="h-4 w-4" />
                Orders
                {activeCount > 0 && (
                  <span className="rounded-full bg-twiggy px-1.5 py-0.5 text-[10px] font-bold text-white">
                    {activeCount}
                  </span>
                )}
              </NavLink>
              <NavLink to="/profile" className={navClass}>
                <User className="h-4 w-4" />
                Profile
              </NavLink>
            </nav>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setMcpOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-orange-200 bg-orange-50 px-3 py-1.5 text-xs font-semibold text-twiggy-dark hover:bg-orange-100 transition"
            >
              <PlugZap className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">MCP Connect</span>
            </button>
            {user && (
              <span className="hidden rounded-full bg-stone-100 px-2.5 py-1 text-xs font-medium text-stone-700 lg:inline-flex">
                {user.city} · {user.diet.toUpperCase()}
              </span>
            )}
            <button
              type="button"
              onClick={logout}
              title="Log out"
              className="rounded-xl p-2 text-stone-500 hover:bg-stone-100 hover:text-stone-900 transition"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Mobile bottom-row navigation */}
        <nav className="flex items-center justify-around border-t border-stone-100 px-2 py-1.5 md:hidden">
          <NavLink to="/" end className={navClass}>
            <Sparkles className="h-3.5 w-3.5" />
            Genie
          </NavLink>
          <NavLink to="/explore" className={navClass}>
            <Compass className="h-3.5 w-3.5" />
            Explore
          </NavLink>
          <NavLink to="/orders" className={navClass}>
            <Package className="h-3.5 w-3.5" />
            Orders {activeCount > 0 ? `(${activeCount})` : ""}
          </NavLink>
          <NavLink to="/profile" className={navClass}>
            <User className="h-3.5 w-3.5" />
            Profile
          </NavLink>
        </nav>
      </header>

      <main className="min-h-0 flex-1">
        <Outlet />
      </main>

      <McpConnectModal open={mcpOpen} onClose={() => setMcpOpen(false)} />
    </div>
  );
}
