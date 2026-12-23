import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { OrderTrackerCard } from "../components/OrderTrackerCard";
import { useOrderStore } from "../store/useOrderStore";

export function OrdersPage() {
  const { orders, loading, fetchOrders, cancelOrder } = useOrderStore();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void fetchOrders();
  }, [fetchOrders]);

  const active = orders.filter((o) =>
    ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY"].includes(o.status)
  );
  const past = orders.filter(
    (o) => !["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY"].includes(o.status)
  );

  async function handleCancel(orderId: string) {
    setError(null);
    try {
      await cancelOrder(orderId, "Cancelled from Orders page");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not cancel order.");
    }
  }

  return (
    <div className="mx-auto h-full max-w-4xl overflow-y-auto p-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-extrabold text-stone-900">Your Orders</h1>
          <p className="text-xs text-stone-500">
            Live status updates stream in real time via SSE from Twiggy&apos;s order simulator.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void fetchOrders()}
          className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </div>

      {error && (
        <div className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
          {error}
        </div>
      )}

      {active.length > 0 && (
        <section className="mt-5 space-y-3">
          <h2 className="text-xs font-bold uppercase tracking-wider text-twiggy-dark">
            Active Orders ({active.length})
          </h2>
          {active.map((order) => (
            <OrderTrackerCard
              key={order.id}
              order={order}
              onCancel={(id) => void handleCancel(id)}
            />
          ))}
        </section>
      )}

      <section className="mt-6 space-y-3">
        <h2 className="text-xs font-bold uppercase tracking-wider text-stone-500">
          Order History ({past.length})
        </h2>
        {past.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-stone-300 bg-white p-8 text-center text-xs text-stone-500">
            No past orders yet. Place your first order from Genie or Explore!
          </div>
        ) : (
          past.map((order) => <OrderTrackerCard key={order.id} order={order} />)
        )}
      </section>
    </div>
  );
}
