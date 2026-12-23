import { useEffect, useState } from "react";
import { AlertTriangle, Clock, ShieldCheck, X } from "lucide-react";
import type { OrderDTO, OrderPreviewDTO } from "../api/client";
import { useOrderStore } from "../store/useOrderStore";
import { useCartStore } from "../store/useCartStore";

export function OrderPreviewModal({
  preview,
  onClose,
  onPlaced,
}: {
  preview: OrderPreviewDTO | null;
  onClose: () => void;
  onPlaced: (order: OrderDTO) => void;
}) {
  const placeOrder = useOrderStore((s) => s.placeOrder);
  const fetchCart = useCartStore((s) => s.fetchCart);
  const [highValueAck, setHighValueAck] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(0);

  useEffect(() => {
    setHighValueAck(false);
    setErrMsg(null);
    if (!preview) return;
    const tick = () => {
      const diff = Math.max(0, Math.floor((new Date(preview.expires_at).getTime() - Date.now()) / 1000));
      setSecondsLeft(diff);
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [preview]);

  if (!preview) return null;

  const expired = secondsLeft <= 0;
  const blockedByHighValue = preview.requires_high_value_confirm && !highValueAck;

  async function handleConfirm() {
    if (!preview) return;
    setSubmitting(true);
    setErrMsg(null);
    try {
      const order = await placeOrder(preview.confirmation_id, highValueAck);
      await fetchCart();
      onPlaced(order);
      onClose();
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : "Could not place order.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs">
      <div className="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-stone-100 px-5 py-4">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-emerald-600" />
            <h3 className="text-base font-bold text-stone-900">Confirm Your Order</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          <div className="flex items-center justify-between rounded-xl bg-stone-50 px-3.5 py-2.5 text-xs">
            <div>
              <p className="font-bold text-stone-900">{preview.restaurant.name}</p>
              <p className="text-stone-500">
                Confirmation ID:{" "}
                <span className="font-mono text-stone-700">
                  {preview.confirmation_id.slice(0, 8)}...
                </span>
              </p>
            </div>
            <div className="text-right">
              <p className="inline-flex items-center gap-1 font-semibold text-stone-700">
                <Clock className="h-3.5 w-3.5 text-twiggy" />
                ETA {preview.eta_minutes}m
              </p>
              <p className={`text-[11px] font-medium ${expired ? "text-red-600" : "text-stone-500"}`}>
                {expired ? "Expired — refresh preview" : `Expires in ${secondsLeft}s`}
              </p>
            </div>
          </div>

          <div className="max-h-48 space-y-1.5 overflow-y-auto text-sm">
            {preview.items.map((item) => (
              <div key={item.dish_id} className="flex justify-between">
                <span className="text-stone-700">
                  {item.quantity} × {item.name}
                </span>
                <span className="font-semibold text-stone-900">₹{item.line_total}</span>
              </div>
            ))}
          </div>

          <div className="space-y-1 border-t border-stone-100 pt-3 text-xs text-stone-600">
            <div className="flex justify-between">
              <span>Subtotal</span>
              <span>₹{preview.subtotal}</span>
            </div>
            <div className="flex justify-between">
              <span>Delivery fee</span>
              <span>{preview.delivery_fee === 0 ? "FREE" : `₹${preview.delivery_fee}`}</span>
            </div>
            <div className="flex justify-between">
              <span>GST (5%)</span>
              <span>₹{preview.tax}</span>
            </div>
            <div className="flex justify-between pt-1.5 text-base font-bold text-stone-900">
              <span>Total Payable</span>
              <span>₹{preview.total}</span>
            </div>
          </div>

          {preview.requires_high_value_confirm && (
            <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
              <input
                type="checkbox"
                checked={highValueAck}
                onChange={(e) => setHighValueAck(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-amber-600"
              />
              <span>
                <span className="flex items-center gap-1 font-bold">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  High-value order check (&gt; ₹2,000)
                </span>
                I explicitly confirm placing this order for{" "}
                <strong>₹{preview.total}</strong>.
              </span>
            </label>
          )}

          {errMsg && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {errMsg}
            </div>
          )}

          <div className="flex gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 rounded-xl border border-stone-200 py-2.5 text-sm font-semibold text-stone-700 hover:bg-stone-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={submitting || expired || blockedByHighValue}
              onClick={() => void handleConfirm()}
              className="flex-1 rounded-xl bg-twiggy py-2.5 text-sm font-semibold text-white hover:bg-twiggy-dark disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting ? "Placing..." : `Place Order · ₹${preview.total}`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
