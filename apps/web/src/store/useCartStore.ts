import { create } from "zustand";
import {
  apiRequest,
  ApiError,
  type CartDTO,
  type OrderPreviewDTO,
} from "../api/client";

const EMPTY_CART: CartDTO = {
  restaurant: null,
  items: [],
  item_count: 0,
  subtotal: 0,
  delivery_fee: 0,
  tax: 0,
  total: 0,
  eta_minutes: 0,
  budget_exceeded: false,
  requires_high_value_confirm: false,
  warnings: [],
};

interface CartState {
  cart: CartDTO;
  preview: OrderPreviewDTO | null;
  loading: boolean;
  error: string | null;
  errorCode: string | null;
  fetchCart: () => Promise<void>;
  setCart: (cart: CartDTO) => void;
  setPreview: (preview: OrderPreviewDTO | null) => void;
  clearError: () => void;
  reset: () => void;
  addItem: (dishId: string, quantity?: number, replaceCart?: boolean) => Promise<boolean>;
  updateQuantity: (dishId: string, quantity: number) => Promise<void>;
  clearCart: () => Promise<void>;
  openPreview: () => Promise<OrderPreviewDTO | null>;
}

export const useCartStore = create<CartState>((set) => ({
  cart: EMPTY_CART,
  preview: null,
  loading: false,
  error: null,
  errorCode: null,

  fetchCart: async () => {
    try {
      const cart = await apiRequest<CartDTO>("/api/cart");
      set({ cart, error: null, errorCode: null });
    } catch (err) {
      if (err instanceof ApiError) set({ error: err.message, errorCode: err.code });
    }
  },

  setCart: (cart) => set({ cart, error: null, errorCode: null }),
  setPreview: (preview) => set({ preview }),
  clearError: () => set({ error: null, errorCode: null }),
  reset: () => set({ cart: EMPTY_CART, preview: null, loading: false, error: null, errorCode: null }),

  addItem: async (dishId, quantity = 1, replaceCart = false) => {
    set({ loading: true, error: null, errorCode: null });
    try {
      const cart = await apiRequest<CartDTO>("/api/cart/items", {
        method: "POST",
        body: JSON.stringify({ dish_id: dishId, quantity, replace_cart: replaceCart }),
      });
      set({ cart, loading: false, preview: null });
      return true;
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not add dish.";
      const code = err instanceof ApiError ? err.code : null;
      set({ error: message, errorCode: code, loading: false });
      return false;
    }
  },

  updateQuantity: async (dishId, quantity) => {
    set({ loading: true, error: null });
    try {
      const cart = await apiRequest<CartDTO>(`/api/cart/items/${dishId}`, {
        method: "PATCH",
        body: JSON.stringify({ quantity }),
      });
      set({ cart, loading: false, preview: null });
    } catch (err) {
      set({ error: err instanceof Error ? err.message : "Update failed.", loading: false });
    }
  },

  clearCart: async () => {
    set({ loading: true, error: null });
    try {
      const cart = await apiRequest<CartDTO>("/api/cart", { method: "DELETE" });
      set({ cart, preview: null, loading: false });
    } catch (err) {
      set({ error: err instanceof Error ? err.message : "Clear failed.", loading: false });
    }
  },

  openPreview: async () => {
    set({ loading: true, error: null });
    try {
      const preview = await apiRequest<OrderPreviewDTO>("/api/orders/preview", {
        method: "POST",
      });
      set({ preview, loading: false });
      return preview;
    } catch (err) {
      set({
        error: err instanceof Error ? err.message : "Could not generate preview.",
        loading: false,
      });
      return null;
    }
  },
}));
