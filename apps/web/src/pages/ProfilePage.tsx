import { useEffect, useState, type FormEvent } from "react";
import { Check, Flame, Heart, Save } from "lucide-react";
import { CITIES, KNOWN_ALLERGENS, type Diet } from "@twiggy/shared";
import { useAuthStore } from "../store/useAuthStore";

export function ProfilePage() {
  const { user, preferences, updateProfile, refreshProfile } = useAuthStore();

  const [name, setName] = useState(user?.name ?? "");
  const [city, setCity] = useState(user?.city ?? "Bengaluru");
  const [address, setAddress] = useState(user?.address ?? "");
  const [diet, setDiet] = useState<Diet>(user?.diet ?? "veg");
  const [allergens, setAllergens] = useState<string[]>(user?.allergens ?? []);
  const [budget, setBudget] = useState(user?.default_budget ?? 500);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void refreshProfile();
  }, [refreshProfile]);

  useEffect(() => {
    if (!user) return;
    setName(user.name);
    setCity(user.city);
    setAddress(user.address);
    setDiet(user.diet);
    setAllergens(user.allergens);
    setBudget(user.default_budget);
  }, [user]);

  const toggleAllergen = (a: string) => {
    setAllergens((prev) =>
      prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]
    );
  };

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setSaved(false);
    setError(null);
    try {
      await updateProfile({
        name,
        city,
        address,
        diet,
        allergens,
        default_budget: budget,
      });
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save profile.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto grid h-full max-w-5xl grid-cols-1 gap-4 overflow-y-auto p-4 lg:grid-cols-3">
      <form
        onSubmit={(e) => void handleSave(e)}
        className="space-y-4 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm lg:col-span-2"
      >
        <div>
          <h1 className="text-xl font-extrabold text-stone-900">Profile &amp; Safety Guardrails</h1>
          <p className="text-xs text-stone-500">
            Changes immediately govern both Genie chat and every external MCP client call.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="text-xs font-semibold text-stone-700">Name</label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2 text-sm outline-none focus:border-twiggy"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-stone-700">City</label>
            <select
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="mt-1 w-full rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm outline-none focus:border-twiggy"
            >
              {CITIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <label className="text-xs font-semibold text-stone-700">Delivery Address</label>
            <input
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2 text-sm outline-none focus:border-twiggy"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-stone-700">Default Budget (₹)</label>
            <input
              type="number"
              min={0}
              max={50000}
              value={budget}
              onChange={(e) => setBudget(Number(e.target.value) || 0)}
              className="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2 text-sm outline-none focus:border-twiggy"
            />
          </div>
        </div>

        <div>
          <label className="text-xs font-semibold text-stone-700">Diet</label>
          <div className="mt-1.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {(["veg", "jain", "eggetarian", "nonveg"] as Diet[]).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDiet(d)}
                className={`rounded-xl border py-2 text-xs font-semibold capitalize transition ${
                  diet === d
                    ? "border-twiggy bg-twiggy-soft text-twiggy-dark"
                    : "border-stone-200 text-stone-600 hover:bg-stone-50"
                }`}
              >
                {d}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="text-xs font-semibold text-stone-700">Blocked Allergens</label>
          <div className="mt-1.5 flex flex-wrap gap-2">
            {KNOWN_ALLERGENS.map((a) => {
              const active = allergens.includes(a);
              return (
                <button
                  key={a}
                  type="button"
                  onClick={() => toggleAllergen(a)}
                  className={`rounded-full border px-3 py-1.5 text-xs font-medium capitalize transition ${
                    active
                      ? "border-red-300 bg-red-50 text-red-700"
                      : "border-stone-200 bg-white text-stone-600 hover:bg-stone-50"
                  }`}
                >
                  {active ? "🚫 " : ""}
                  {a.replace("_", " ")}
                </button>
              );
            })}
          </div>
        </div>

        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 rounded-xl bg-twiggy px-5 py-2.5 text-sm font-bold text-white hover:bg-twiggy-dark disabled:opacity-50 transition"
        >
          {saved ? <Check className="h-4 w-4" /> : <Save className="h-4 w-4" />}
          {saved ? "Saved!" : saving ? "Saving..." : "Save Profile"}
        </button>
      </form>

      {/* G2 Preference Memory Panel */}
      <aside className="space-y-4 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
        <div className="flex items-center gap-2">
          <Heart className="h-4 w-4 text-twiggy" />
          <h2 className="text-sm font-bold text-stone-900">Preference Memory (G2)</h2>
        </div>

        {!preferences || preferences.total_orders === 0 ? (
          <p className="text-xs text-stone-500">
            Place a few orders and Genie will learn your favorite restaurants, dishes, and spice
            comfort level automatically.
          </p>
        ) : (
          <div className="space-y-4 text-xs">
            <div className="flex items-center justify-between rounded-xl bg-stone-50 px-3 py-2.5">
              <span className="text-stone-600">Past orders</span>
              <span className="font-bold text-stone-900">{preferences.total_orders}</span>
            </div>
            {preferences.avg_spice_level !== null && (
              <div className="flex items-center justify-between rounded-xl bg-orange-50 px-3 py-2.5">
                <span className="inline-flex items-center gap-1 text-orange-800">
                  <Flame className="h-3.5 w-3.5" />
                  Typical spice
                </span>
                <span className="font-bold text-orange-900">
                  {preferences.avg_spice_level}/5
                </span>
              </div>
            )}

            {preferences.favorite_restaurants.length > 0 && (
              <div>
                <h3 className="mb-1.5 font-semibold text-stone-700">Favorite Restaurants</h3>
                <div className="space-y-1.5">
                  {preferences.favorite_restaurants.map((r) => (
                    <div
                      key={r.restaurant_id}
                      className="flex items-center justify-between rounded-lg border border-stone-100 px-2.5 py-2"
                    >
                      <div>
                        <p className="font-semibold text-stone-800">{r.name}</p>
                        <p className="text-[11px] text-stone-500">{r.cuisine}</p>
                      </div>
                      <span className="rounded-full bg-stone-100 px-2 py-0.5 text-[10px] font-semibold">
                        {r.order_count}×
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {preferences.favorite_dishes.length > 0 && (
              <div>
                <h3 className="mb-1.5 font-semibold text-stone-700">Top Dishes</h3>
                <div className="space-y-1">
                  {preferences.favorite_dishes.map((d) => (
                    <div key={d.dish_id} className="flex justify-between py-0.5">
                      <span className="text-stone-700">{d.name}</span>
                      <span className="font-semibold text-stone-500">{d.count}×</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </aside>
    </div>
  );
}
