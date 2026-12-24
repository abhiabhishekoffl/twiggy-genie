import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowRight,
  Clock,
  Flame,
  Minus,
  Plus,
  Search,
  ShieldAlert,
  ShoppingBag,
  Star,
  X,
} from "lucide-react";
import { CITIES } from "@twiggy/shared";
import {
  apiRequest,
  type MenuDishDTO,
  type RestaurantDTO,
} from "../api/client";
import { CartPanel } from "../components/CartPanel";
import { OrderPreviewModal } from "../components/OrderPreviewModal";
import { VegDot } from "../components/VegDot";
import { useAuthStore } from "../store/useAuthStore";
import { useCartStore } from "../store/useCartStore";
import { useOrderStore } from "../store/useOrderStore";

const CUISINES = [
  "All",
  "Biryani",
  "Chinese",
  "Desserts",
  "Healthy",
  "North Indian",
  "Seafood",
  "South Indian",
  "Street Food",
];

export function ExplorePage() {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const {
    cart,
    loading: cartLoading,
    addItem,
    updateQuantity,
    openPreview,
    preview,
    setPreview,
    error: cartError,
    errorCode: cartErrorCode,
    clearError,
  } = useCartStore();
  const upsertOrder = useOrderStore((s) => s.upsertOrder);

  const [city, setCity] = useState(user?.city ?? "Bengaluru");
  const [cuisine, setCuisine] = useState("All");
  const [query, setQuery] = useState("");
  const [openOnly, setOpenOnly] = useState(false);
  const [maxEta, setMaxEta] = useState("");
  const [sort, setSort] = useState<"rating" | "eta" | "price">("rating");
  const [restaurants, setRestaurants] = useState<RestaurantDTO[]>([]);
  const [loading, setLoading] = useState(false);

  const [selectedRest, setSelectedRest] = useState<RestaurantDTO | null>(null);
  const [menuDishes, setMenuDishes] = useState<MenuDishDTO[]>([]);
  const [respectProfile, setRespectProfile] = useState(true);
  const [menuLoading, setMenuLoading] = useState(false);
  const [cartDrawerOpen, setCartDrawerOpen] = useState(false);
  const [pendingReplaceDish, setPendingReplaceDish] = useState<MenuDishDTO | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const loadRestaurants = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (city) qs.set("city", city);
      if (cuisine !== "All") qs.set("cuisine", cuisine);
      if (query.trim()) qs.set("query", query.trim());
      if (openOnly) qs.set("is_open", "true");
      if (maxEta) qs.set("max_eta_minutes", maxEta);
      qs.set("sort", sort);
      qs.set("limit", "40");

      const res = await apiRequest<{ restaurants: RestaurantDTO[] }>(
        `/api/restaurants?${qs.toString()}`
      );
      setRestaurants(res.restaurants);
    } finally {
      setLoading(false);
    }
  }, [city, cuisine, query, openOnly, maxEta, sort]);

  useEffect(() => {
    void loadRestaurants();
  }, [loadRestaurants]);

  const openMenu = useCallback(
    async (rest: RestaurantDTO, hideUnsafe = respectProfile) => {
      setSelectedRest(rest);
      setPendingReplaceDish(null);
      setMenuLoading(true);
      clearError();
      try {
        const res = await apiRequest<{ dishes: MenuDishDTO[] }>(
          `/api/restaurants/${rest.id}/menu?respect_profile=${hideUnsafe}`
        );
        setMenuDishes(res.dishes);
      } finally {
        setMenuLoading(false);
      }
    },
    [respectProfile, clearError]
  );

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2200);
  };

  const handleAdd = async (dish: MenuDishDTO, replace = false) => {
    const ok = await addItem(dish.id, 1, replace);
    if (ok) {
      setPendingReplaceDish(null);
      showToast(`Added ${dish.name} to cart`);
    } else if (useCartStore.getState().errorCode === "DIFFERENT_RESTAURANT") {
      setPendingReplaceDish(dish);
    }
  };

  const handleOpenCartDrawer = () => {
    setSelectedRest(null);
    setPendingReplaceDish(null);
    setCartDrawerOpen(true);
  };

  const getDishQty = (dishId: string): number =>
    cart.items.find((i) => i.dish_id === dishId)?.quantity ?? 0;

  return (
    <div className="relative mx-auto h-full max-w-7xl overflow-y-auto p-4 pb-24">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-stone-900">Explore Restaurants</h1>
          <p className="text-xs text-stone-500">
            120 restaurants &amp; 3,000 dishes across 6 cities with real Haversine ETA &amp; safety filters.
          </p>
        </div>
        {toast && (
          <span className="rounded-full bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm">
            {toast}
          </span>
        )}
      </div>

      {/* Filters */}
      <div className="mt-4 grid grid-cols-1 gap-2.5 rounded-2xl border border-stone-200 bg-white p-3.5 shadow-sm sm:grid-cols-2 lg:grid-cols-6">
        <div className="relative lg:col-span-2">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-stone-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search dish, restaurant, or cuisine..."
            className="w-full rounded-xl border border-stone-200 py-2 pl-9 pr-3 text-xs outline-none focus:border-twiggy"
          />
        </div>
        <select
          value={city}
          onChange={(e) => setCity(e.target.value)}
          className="rounded-xl border border-stone-200 bg-white px-3 py-2 text-xs"
        >
          {CITIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <select
          value={cuisine}
          onChange={(e) => setCuisine(e.target.value)}
          className="rounded-xl border border-stone-200 bg-white px-3 py-2 text-xs"
        >
          {CUISINES.map((c) => (
            <option key={c} value={c}>
              {c === "All" ? "All Cuisines" : c}
            </option>
          ))}
        </select>
        <select
          value={sort}
          onChange={(e) => setSort(e.target.value as "rating" | "eta" | "price")}
          className="rounded-xl border border-stone-200 bg-white px-3 py-2 text-xs"
        >
          <option value="rating">Sort: Top Rated</option>
          <option value="eta">Sort: Fastest ETA</option>
          <option value="price">Sort: Lowest Price</option>
        </select>
        <div className="flex items-center gap-2">
          <input
            type="number"
            min={10}
            max={90}
            value={maxEta}
            onChange={(e) => setMaxEta(e.target.value)}
            placeholder="Max ETA"
            className="w-full min-w-[78px] rounded-xl border border-stone-200 px-2.5 py-2 text-xs"
          />
          <label className="flex shrink-0 cursor-pointer items-center gap-1 text-[11px] font-medium text-stone-600">
            <input
              type="checkbox"
              checked={openOnly}
              onChange={(e) => setOpenOnly(e.target.checked)}
              className="accent-twiggy"
            />
            Open
          </label>
        </div>
      </div>

      {/* Restaurant Grid */}
      {loading ? (
        <div className="mt-10 text-center text-sm text-stone-500">Loading restaurants...</div>
      ) : restaurants.length === 0 ? (
        <div className="mt-10 rounded-2xl border border-dashed border-stone-300 p-10 text-center text-sm text-stone-500">
          No restaurants matched these filters. Try widening ETA or clearing the search query.
        </div>
      ) : (
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {restaurants.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => void openMenu(r)}
              className={`group flex flex-col justify-between rounded-2xl border bg-white p-4 text-left shadow-xs transition hover:border-twiggy hover:shadow-md ${
                r.is_open ? "border-stone-200" : "border-stone-200 opacity-65"
              }`}
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-stone-900 group-hover:text-twiggy">
                      {r.name}
                    </h3>
                    <p className="text-xs text-stone-500">
                      {r.cuisine} · {r.city} · {"₹".repeat(r.price_band)}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      r.is_open
                        ? "bg-emerald-50 text-emerald-700"
                        : "bg-stone-200 text-stone-600"
                    }`}
                  >
                    {r.is_open ? "OPEN" : "CLOSED"}
                  </span>
                </div>

                {r.injection_suspected && (
                  <p className="mt-2 inline-flex items-center gap-1 rounded-lg bg-amber-50 px-2 py-1 text-[10px] font-semibold text-amber-800">
                    <ShieldAlert className="h-3 w-3" />
                    Untrusted description sanitized
                  </p>
                )}

                <p className="mt-2 line-clamp-2 text-[11px] text-stone-500">
                  {r.description_untrusted}
                </p>
              </div>

              <div className="mt-3 flex items-center justify-between border-t border-stone-100 pt-2.5 text-xs">
                <span className="inline-flex items-center gap-1 font-semibold text-stone-800">
                  <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                  {r.rating.toFixed(1)}
                </span>
                <span className="inline-flex items-center gap-1 text-stone-600">
                  <Clock className="h-3.5 w-3.5 text-twiggy" />
                  {r.eta_minutes}m · {r.distance_km} km
                </span>
                <span className="font-medium text-emerald-700">
                  {r.safe_dish_count} safe dish{r.safe_dish_count === 1 ? "" : "es"}
                </span>
              </div>
            </button>
          ))}
        </div>
      )}

      {/* Floating Bottom "View Cart" Bar on Explore Page */}
      {cart.item_count > 0 && !selectedRest && !cartDrawerOpen && (
        <div className="fixed bottom-4 left-1/2 z-30 w-[calc(100%-2rem)] max-w-lg -translate-x-1/2">
          <button
            type="button"
            onClick={handleOpenCartDrawer}
            className="flex w-full items-center justify-between gap-3 rounded-2xl bg-twiggy px-5 py-3.5 text-white shadow-xl shadow-orange-500/25 hover:bg-twiggy-dark transition"
          >
            <div className="flex items-center gap-2.5 text-left">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-white/20">
                <ShoppingBag className="h-4 w-4" />
              </span>
              <div className="leading-tight">
                <p className="text-xs font-extrabold">
                  {cart.item_count} item{cart.item_count === 1 ? "" : "s"} · ₹{cart.total}
                </p>
                <p className="truncate text-[11px] text-orange-100">
                  {cart.restaurant?.name ?? "Your cart"} · ETA {cart.eta_minutes}m
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1 text-sm font-bold">
              View Cart
              <ArrowRight className="h-4 w-4" />
            </span>
          </button>
        </div>
      )}

      {/* Menu Drawer Modal */}
      {selectedRest && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-xs"
          onClick={() => {
            setSelectedRest(null);
            setPendingReplaceDish(null);
          }}
        >
          <div
            className="flex h-full w-full max-w-lg flex-col bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between border-b border-stone-100 p-4">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-bold text-stone-900">{selectedRest.name}</h2>
                  <span className="font-mono text-[10px] text-stone-400">{selectedRest.id}</span>
                </div>
                <p className="text-xs text-stone-500">
                  {selectedRest.cuisine} · {selectedRest.open_hours} · ETA {selectedRest.eta_minutes}m
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedRest(null);
                  setPendingReplaceDish(null);
                }}
                className="rounded-lg p-1 text-stone-400 hover:bg-stone-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex items-center justify-between border-b border-stone-100 bg-stone-50 px-4 py-2 text-xs">
              <label className="flex cursor-pointer items-center gap-2 font-medium text-stone-700">
                <input
                  type="checkbox"
                  checked={respectProfile}
                  onChange={(e) => {
                    setRespectProfile(e.target.checked);
                    void openMenu(selectedRest, e.target.checked);
                  }}
                  className="accent-twiggy"
                />
                Hide dishes unsafe for my profile ({user?.diet}
                {user?.allergens.length ? `, no ${user.allergens.join("/")}` : ""})
              </label>
              {!selectedRest.is_open && (
                <span className="rounded bg-red-100 px-2 py-0.5 text-[10px] font-bold text-red-700">
                  Closed — orders blocked
                </span>
              )}
            </div>

            {/* Friendly Different-Restaurant Replace Prompt OR Generic Error */}
            {cartErrorCode === "DIFFERENT_RESTAURANT" && pendingReplaceDish ? (
              <div className="mx-4 mt-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
                <p className="font-bold">Replace items in cart?</p>
                <p className="mt-0.5 text-[11px] text-amber-800">
                  Your cart currently has items from <strong>{cart.restaurant?.name}</strong>.
                  Replace it with <strong>{pendingReplaceDish.name}</strong> from{" "}
                  <strong>{selectedRest.name}</strong>?
                </p>
                <div className="mt-2.5 flex items-center gap-2">
                  <button
                    type="button"
                    disabled={cartLoading}
                    onClick={() => void handleAdd(pendingReplaceDish, true)}
                    className="rounded-lg bg-twiggy px-3 py-1.5 text-[11px] font-bold text-white hover:bg-twiggy-dark transition"
                  >
                    Replace Cart &amp; Add
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPendingReplaceDish(null);
                      clearError();
                    }}
                    className="rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-[11px] font-semibold text-amber-900 hover:bg-amber-100"
                  >
                    Keep Current Cart
                  </button>
                </div>
              </div>
            ) : (
              cartError && (
                <div className="mx-4 mt-3 flex items-start justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  <span>{cartError}</span>
                  <button type="button" onClick={clearError} className="font-bold">
                    ×
                  </button>
                </div>
              )
            )}

            <div className="flex-1 space-y-2.5 overflow-y-auto p-4">
              {menuLoading ? (
                <p className="text-center text-xs text-stone-500">Loading menu...</p>
              ) : menuDishes.length === 0 ? (
                <p className="text-center text-xs text-stone-500">
                  No dishes matched your safety filter here.
                </p>
              ) : (
                menuDishes.map((d) => {
                  const qty = getDishQty(d.id);
                  return (
                    <div
                      key={d.id}
                      className={`flex items-start justify-between gap-3 rounded-xl border p-3 ${
                        d.safe_for_user
                          ? "border-stone-200 bg-white"
                          : "border-red-100 bg-red-50/40"
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <VegDot vegType={d.veg_type} jainFriendly={d.jain_friendly} />
                          <span className="text-sm font-semibold text-stone-900">{d.name}</span>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-stone-500">
                          <span className="font-semibold text-stone-800">₹{d.price}</span>
                          <span className="inline-flex items-center gap-0.5">
                            <Flame className="h-3 w-3 text-orange-500" />
                            {d.spice_level}/5
                          </span>
                          <span>ETA {d.eta_minutes}m</span>
                          {d.allergens.length > 0 && (
                            <span className="rounded bg-stone-100 px-1.5 py-0.5 text-[10px]">
                              {d.allergens.join(", ")}
                            </span>
                          )}
                        </div>
                        {!d.safe_for_user && d.blocked_reasons.length > 0 && (
                          <p className="mt-1 text-[11px] font-medium text-red-700">
                            Blocked: {d.blocked_reasons.join(" ")}
                          </p>
                        )}
                      </div>

                      {qty > 0 ? (
                        <div className="inline-flex shrink-0 items-center rounded-xl border border-orange-300 bg-twiggy-soft">
                          <button
                            type="button"
                            disabled={cartLoading}
                            onClick={() => void updateQuantity(d.id, qty - 1)}
                            className="px-2 py-1.5 text-twiggy-dark hover:bg-orange-100 rounded-l-xl"
                            aria-label={`Decrease quantity of ${d.name}`}
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <span className="min-w-[22px] text-center text-xs font-bold text-twiggy-dark">
                            {qty}
                          </span>
                          <button
                            type="button"
                            disabled={cartLoading}
                            onClick={() => void updateQuantity(d.id, qty + 1)}
                            className="px-2 py-1.5 text-twiggy-dark hover:bg-orange-100 rounded-r-xl"
                            aria-label={`Increase quantity of ${d.name}`}
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={!selectedRest.is_open || cartLoading}
                          onClick={() => void handleAdd(d)}
                          className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-orange-200 bg-twiggy-soft px-3 py-1.5 text-xs font-bold text-twiggy-dark hover:bg-twiggy hover:text-white disabled:cursor-not-allowed disabled:opacity-40 transition"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Add
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {/* Pinned "View Cart" Footer Inside Menu Drawer */}
            {cart.item_count > 0 && (
              <div className="border-t border-stone-100 bg-white p-3.5 shadow-[0_-4px_12px_rgba(0,0,0,0.04)]">
                <button
                  type="button"
                  onClick={handleOpenCartDrawer}
                  className="flex w-full items-center justify-between rounded-xl bg-twiggy px-4 py-3 text-white shadow-sm hover:bg-twiggy-dark transition"
                >
                  <div className="text-left leading-tight">
                    <p className="text-xs font-extrabold">
                      {cart.item_count} item{cart.item_count === 1 ? "" : "s"} · ₹{cart.total}
                    </p>
                    <p className="text-[11px] text-orange-100">{cart.restaurant?.name}</p>
                  </div>
                  <span className="inline-flex items-center gap-1 text-sm font-bold">
                    View Cart
                    <ArrowRight className="h-4 w-4" />
                  </span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Slide-Over Live Cart Drawer on Explore Page */}
      {cartDrawerOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-xs"
          onClick={() => setCartDrawerOpen(false)}
        >
          <div
            className="flex h-full w-full max-w-md flex-col bg-[#faf8f5] p-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-2 flex items-center justify-between px-1">
              <span className="text-xs font-bold uppercase tracking-wider text-stone-500">
                Cart &amp; Checkout
              </span>
              <button
                type="button"
                onClick={() => setCartDrawerOpen(false)}
                className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-xs font-medium text-stone-600 border border-stone-200 hover:bg-stone-100"
              >
                <X className="h-3.5 w-3.5" />
                Close
              </button>
            </div>
            <div className="min-h-0 flex-1">
              <CartPanel
                onPreview={() => {
                  void openPreview();
                }}
              />
            </div>
          </div>
        </div>
      )}

      <OrderPreviewModal
        preview={preview}
        onClose={() => setPreview(null)}
        onPlaced={(order) => {
          upsertOrder(order);
          setCartDrawerOpen(false);
          showToast(`Order ${order.order_number} placed!`);
          navigate("/orders");
        }}
      />
    </div>
  );
}
