import { create } from "zustand";
import {
  apiRequest,
  getStoredToken,
  setStoredToken,
  type AuthResponseDTO,
  type PreferenceMemoryDTO,
  type UserProfileDTO,
} from "../api/client";
import { useCartStore } from "./useCartStore";
import { useOrderStore } from "./useOrderStore";

function resetUserScopedStores() {
  useCartStore.getState().reset();
  useOrderStore.getState().reset();
}

interface AuthState {
  token: string | null;
  user: UserProfileDTO | null;
  preferences: PreferenceMemoryDTO | null;
  hydrated: boolean;
  hydrate: () => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  signup: (payload: {
    name: string;
    email: string;
    password: string;
    city: string;
    address: string;
    diet: "veg" | "jain" | "eggetarian" | "nonveg";
    allergens: string[];
    default_budget: number;
  }) => Promise<void>;
  refreshProfile: () => Promise<void>;
  updateProfile: (payload: Partial<UserProfileDTO>) => Promise<void>;
  logout: () => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  token: getStoredToken(),
  user: null,
  preferences: null,
  hydrated: false,

  hydrate: async () => {
    const token = getStoredToken();
    if (!token) {
      set({ token: null, user: null, preferences: null, hydrated: true });
      return;
    }
    try {
      const res = await apiRequest<{
        user: UserProfileDTO;
        preferences: PreferenceMemoryDTO;
      }>("/api/profile");
      set({ token, user: res.user, preferences: res.preferences, hydrated: true });
    } catch {
      setStoredToken(null);
      set({ token: null, user: null, preferences: null, hydrated: true });
    }
  },

  login: async (email, password) => {
    const res = await apiRequest<AuthResponseDTO>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
    resetUserScopedStores();
    setStoredToken(res.token);
    set({ token: res.token, user: res.user, preferences: null, hydrated: true });
    try {
      const prof = await apiRequest<{ preferences: PreferenceMemoryDTO }>("/api/profile");
      set({ preferences: prof.preferences });
    } catch {
      // non-fatal
    }
  },

  signup: async (payload) => {
    const res = await apiRequest<AuthResponseDTO>("/api/auth/signup", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    resetUserScopedStores();
    setStoredToken(res.token);
    set({ token: res.token, user: res.user, preferences: null, hydrated: true });
  },

  refreshProfile: async () => {
    const res = await apiRequest<{
      user: UserProfileDTO;
      preferences: PreferenceMemoryDTO;
    }>("/api/profile");
    set({ user: res.user, preferences: res.preferences });
  },

  updateProfile: async (payload) => {
    const res = await apiRequest<{ user: UserProfileDTO }>("/api/profile", {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
    set({ user: res.user });
  },

  logout: () => {
    setStoredToken(null);
    resetUserScopedStores();
    set({ token: null, user: null, preferences: null });
  },
}));
