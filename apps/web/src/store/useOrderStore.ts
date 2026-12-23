import { create } from "zustand";
import { apiRequest, type OrderDTO } from "../api/client";

interface OrderState {
  orders: OrderDTO[];
  loading: boolean;
  error: string | null;
  fetchOrders: () => Promise<void>;
  upsertOrder: (order: OrderDTO) => void;
  placeOrder: (confirmationId: string, highValueConfirmed: boolean) => Promise<OrderDTO>;
  cancelOrder: (orderId: string, reason?: string) => Promise<OrderDTO>;
  reset: () => void;
}

export const useOrderStore = create<OrderState>((set, get) => ({
  orders: [],
  loading: false,
  error: null,

  fetchOrders: async () => {
    set({ loading: true, error: null });
    try {
      const res = await apiRequest<{ orders: OrderDTO[] }>("/api/orders");
      set({ orders: res.orders, loading: false });
    } catch (err) {
      set({ error: err instanceof Error ? err.message : "Failed to load orders.", loading: false });
    }
  },

  upsertOrder: (order) => {
    const existing = get().orders;
    const idx = existing.findIndex((o) => o.id === order.id);
    if (idx === -1) {
      set({ orders: [order, ...existing] });
    } else {
      const next = [...existing];
      next[idx] = order;
      set({ orders: next });
    }
  },

  placeOrder: async (confirmationId, highValueConfirmed) => {
    const res = await apiRequest<{ order: OrderDTO }>("/api/orders", {
      method: "POST",
      body: JSON.stringify({
        confirmation_id: confirmationId,
        high_value_confirmed: highValueConfirmed,
      }),
    });
    get().upsertOrder(res.order);
    return res.order;
  },

  cancelOrder: async (orderId, reason) => {
    const res = await apiRequest<{ order: OrderDTO }>(`/api/orders/${orderId}/cancel`, {
      method: "POST",
      body: JSON.stringify({ reason }),
    });
    get().upsertOrder(res.order);
    return res.order;
  },

  reset: () => set({ orders: [], loading: false, error: null }),
}));
