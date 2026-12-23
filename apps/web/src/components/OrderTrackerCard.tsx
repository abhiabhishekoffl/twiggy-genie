import { Check, Clock, PackageCheck, Truck, UtensilsCrossed, XCircle } from "lucide-react";
import { ACTIVE_LIFECYCLE_STEPS } from "@twiggy/shared";
import type { OrderDTO } from "../api/client";

const STEP_LABELS: Record<string, string> = {
  PLACED: "Placed",
  ACCEPTED: "Accepted",
  PREPARING: "Preparing",
  OUT_FOR_DELIVERY: "On the way",
  DELIVERED: "Delivered",
};

export function OrderTrackerCard({
  order,
  compact = false,
  onCancel,
}: {
  order: OrderDTO;
  compact?: boolean;
  onCancel?: (orderId: string) => void;
}) {
  const isCancelled = order.status === "CANCELLED";
  const isDelivered = order.status === "DELIVERED";
  const currentIdx = ACTIVE_LIFECYCLE_STEPS.indexOf(
    order.status as (typeof ACTIVE_LIFECYCLE_STEPS)[number]
  );

  return (
    <div
      className={`rounded-2xl border ${
        isCancelled
          ? "border-red-200 bg-red-50/40"
          : isDelivered
            ? "border-emerald-200 bg-emerald-50/40"
            : "border-orange-200 bg-white shadow-sm"
      } ${compact ? "p-3.5" : "p-5"}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            className={`inline-flex h-8 w-8 items-center justify-center rounded-xl ${
              isCancelled
                ? "bg-red-100 text-red-600"
                : isDelivered
                  ? "bg-emerald-100 text-emerald-600"
                  : "bg-twiggy-soft text-twiggy"
            }`}
          >
            {isCancelled ? (
              <XCircle className="h-4 w-4" />
            ) : isDelivered ? (
              <PackageCheck className="h-4 w-4" />
            ) : order.status === "OUT_FOR_DELIVERY" ? (
              <Truck className="h-4 w-4" />
            ) : (
              <UtensilsCrossed className="h-4 w-4" />
            )}
          </span>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold text-stone-900">{order.order_number}</span>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                  isCancelled
                    ? "bg-red-100 text-red-700"
                    : isDelivered
                      ? "bg-emerald-100 text-emerald-700"
                      : "bg-twiggy-soft text-twiggy-dark"
                }`}
              >
                {STEP_LABELS[order.status] ?? order.status}
              </span>
            </div>
            <p className="text-xs text-stone-500">
              {order.restaurant_name} · ₹{order.total} ·{" "}
              {order.items.reduce((s, i) => s + i.quantity, 0)} item(s)
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {!isCancelled && !isDelivered && (
            <span className="inline-flex items-center gap-1 rounded-full bg-stone-100 px-2.5 py-1 text-xs font-medium text-stone-700">
              <Clock className="h-3.5 w-3.5 text-twiggy" />
              ETA {order.eta_minutes}m
            </span>
          )}
          {order.can_cancel && onCancel && (
            <button
              type="button"
              onClick={() => onCancel(order.id)}
              className="rounded-lg border border-red-200 bg-white px-2.5 py-1 text-xs font-medium text-red-600 hover:bg-red-50 transition"
            >
              Cancel
            </button>
          )}
        </div>
      </div>

      {!isCancelled && (
        <div className="mt-4">
          <div className="flex items-center justify-between gap-1">
            {ACTIVE_LIFECYCLE_STEPS.map((step, idx) => {
              const done = idx < currentIdx || isDelivered;
              const active = idx === currentIdx && !isDelivered;
              return (
                <div key={step} className="flex flex-1 flex-col items-center">
                  <div className="flex w-full items-center">
                    <div
                      className={`h-0.5 flex-1 ${
                        idx === 0 ? "bg-transparent" : idx <= currentIdx ? "bg-twiggy" : "bg-stone-200"
                      }`}
                    />
                    <div
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 text-[10px] font-bold transition ${
                        done
                          ? "border-twiggy bg-twiggy text-white"
                          : active
                            ? "border-twiggy bg-white text-twiggy ring-4 ring-orange-100"
                            : "border-stone-200 bg-white text-stone-400"
                      }`}
                    >
                      {done ? <Check className="h-3 w-3" /> : idx + 1}
                    </div>
                    <div
                      className={`h-0.5 flex-1 ${
                        idx === ACTIVE_LIFECYCLE_STEPS.length - 1
                          ? "bg-transparent"
                          : idx < currentIdx
                            ? "bg-twiggy"
                            : "bg-stone-200"
                      }`}
                    />
                  </div>
                  <span
                    className={`mt-1.5 text-[10px] font-medium ${
                      active ? "text-twiggy-dark" : done ? "text-stone-700" : "text-stone-400"
                    }`}
                  >
                    {STEP_LABELS[step]}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {!compact && order.items.length > 0 && (
        <div className="mt-4 border-t border-stone-100 pt-3 text-xs text-stone-600">
          {order.items.map((item) => (
            <div key={item.dish_id} className="flex justify-between py-0.5">
              <span>
                {item.quantity} × {item.name}
              </span>
              <span className="font-medium text-stone-800">₹{item.line_total}</span>
            </div>
          ))}
          {order.cancel_reason && (
            <p className="mt-2 text-red-600">Reason: {order.cancel_reason}</p>
          )}
        </div>
      )}
    </div>
  );
}
