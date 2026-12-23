import { AlertTriangle, Clock, Minus, Plus, ShieldCheck, ShoppingBag, Trash2 } from "lucide-react";
import { useAuthStore } from "../store/useAuthStore";
import { useCartStore } from "../store/useCartStore";
import { VegDot } from "./VegDot";

export function CartPanel({ onPreview }: { onPreview: () => void }) {
  const user = useAuthStore((s) => s.user);
  const { cart, loading, error, updateQuantity, clearCart, clearError } = useCartStore();

  return (
    <aside className="flex h-full flex-col rounded-2xl border border-stone-200 bg-white shadow-sm">
      <div className="flex items-center justify-between border-b border-stone-100 px-4 py-3.5">
        <div className="flex items-center gap-2">
          <ShoppingBag className="h-4 w-4 text-twiggy" />
          <h2 className="text-sm font-bold text-stone-900">Live Cart</h2>
          {cart.item_count > 0 && (
            <span className="rounded-full bg-twiggy-soft px-2 py-0.5 text-[11px] font-bold text-twiggy-dark">
              {cart.item_count}
            </span>
          )}
        </div>
        {cart.item_count > 0 && (
          <button
            type="button"
            onClick={() => void clearCart()}
            disabled={loading}
            className="inline-flex items-center gap-1 text-xs font-medium text-stone-400 hover:text-red-600 transition"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Clear
          </button>
        )}
      </div>

      {error && (
        <div className="mx-3 mt-3 flex items-start justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          <span>{error}</span>
          <button type="button" onClick={clearError} className="font-bold">
            ×
          </button>
        </div>
      )}

      {cart.item_count === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center p-6 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-stone-100 text-stone-400">
            <ShoppingBag className="h-6 w-6" />
          </div>
          <p className="mt-3 text-sm font-semibold text-stone-700">Your cart is empty</p>
          <p className="mt-1 text-xs text-stone-400">
            Ask Genie for something spicy, veg, or Jain — or browse Explore.
          </p>
        </div>
      ) : (
        <>
          {cart.restaurant && (
            <div className="border-b border-stone-100 bg-stone-50/70 px-4 py-2.5">
              <div className="flex items-center justify-between gap-2">
                <p className="truncate text-xs font-bold text-stone-800">
                  {cart.restaurant.name}
                </p>
                <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-stone-600">
                  <Clock className="h-3 w-3 text-twiggy" />
                  {cart.eta_minutes}m
                </span>
              </div>
              <p className="text-[11px] text-stone-500">
                {cart.restaurant.cuisine} · {cart.restaurant.distance_km} km
              </p>
            </div>
          )}

          <div className="flex-1 space-y-2 overflow-y-auto px-4 py-3">
            {cart.items.map((item) => (
              <div
                key={item.dish_id}
                className="flex items-start justify-between gap-2 rounded-xl border border-stone-100 p-2.5"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <VegDot vegType={item.veg_type} jainFriendly={item.jain_friendly} />
                    <span className="truncate text-xs font-semibold text-stone-900">
                      {item.name}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-stone-500">
                    ₹{item.unit_price} each · Spice {item.spice_level}/5
                  </p>
                </div>

                <div className="flex shrink-0 flex-col items-end gap-1.5">
                  <span className="text-xs font-bold text-stone-900">₹{item.line_total}</span>
                  <div className="inline-flex items-center rounded-lg border border-stone-200 bg-white">
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => void updateQuantity(item.dish_id, item.quantity - 1)}
                      className="px-1.5 py-1 text-stone-600 hover:text-twiggy"
                      aria-label={`Decrease quantity of ${item.name}`}
                    >
                      <Minus className="h-3 w-3" />
                    </button>
                    <span className="min-w-[20px] text-center text-xs font-semibold">
                      {item.quantity}
                    </span>
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => void updateQuantity(item.dish_id, item.quantity + 1)}
                      className="px-1.5 py-1 text-stone-600 hover:text-twiggy"
                      aria-label={`Increase quantity of ${item.name}`}
                    >
                      <Plus className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              </div>
            ))}

            {cart.warnings.length > 0 && (
              <div className="space-y-1.5 pt-1">
                {cart.warnings.map((w, idx) => (
                  <div
                    key={idx}
                    className={`flex items-start gap-2 rounded-xl border px-3 py-2 text-[11px] ${
                      w.toLowerCase().includes("high-value")
                        ? "border-amber-300 bg-amber-50 text-amber-900"
                        : "border-orange-200 bg-orange-50 text-orange-800"
                    }`}
                  >
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>{w}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="border-t border-stone-100 bg-stone-50/50 p-4">
            {user && (
              <div className="mb-3 flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50/70 px-2.5 py-1.5 text-[11px] font-medium text-emerald-800">
                <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                <span className="truncate">
                  Verified safe for <span className="capitalize">{user.diet}</span>
                  {user.allergens.length > 0 ? ` · No ${user.allergens.join(", ")}` : ""}
                </span>
              </div>
            )}
            <div className="space-y-1 text-xs text-stone-600">
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span>₹{cart.subtotal}</span>
              </div>
              <div className="flex justify-between">
                <span>Delivery fee</span>
                <span>{cart.delivery_fee === 0 ? "FREE" : `₹${cart.delivery_fee}`}</span>
              </div>
              <div className="flex justify-between">
                <span>GST (5%)</span>
                <span>₹{cart.tax}</span>
              </div>
              <div className="flex justify-between border-t border-stone-200 pt-2 text-sm font-bold text-stone-900">
                <span>Total</span>
                <span>₹{cart.total}</span>
              </div>
            </div>

            <button
              type="button"
              onClick={onPreview}
              disabled={loading || !cart.restaurant?.is_open}
              className="mt-3 w-full rounded-xl bg-twiggy py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-twiggy-dark disabled:cursor-not-allowed disabled:opacity-50 transition"
            >
              Preview Order →
            </button>
          </div>
        </>
      )}
    </aside>
  );
}
