import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { PlugZap, ShieldCheck, Sparkles, UtensilsCrossed } from "lucide-react";
import { CITIES, KNOWN_ALLERGENS, type Diet } from "@twiggy/shared";
import { useAuthStore } from "../store/useAuthStore";

export function AuthPage() {
  const navigate = useNavigate();
  const { login, signup } = useAuthStore();

  const [mode, setMode] = useState<"login" | "signup">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [city, setCity] = useState<string>("Bengaluru");
  const [address, setAddress] = useState("");
  const [diet, setDiet] = useState<Diet>("veg");
  const [allergens, setAllergens] = useState<string[]>([]);
  const [budget, setBudget] = useState(500);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggleAllergen = (a: string) => {
    setAllergens((prev) =>
      prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]
    );
  };

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (mode === "login") {
        await login(email, password);
      } else {
        await signup({
          name,
          email,
          password,
          city,
          address: address || `${city} City Center`,
          diet,
          allergens,
          default_budget: budget,
        });
      }
      navigate("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed.");
    } finally {
      setBusy(false);
    }
  }

  async function demoSignIn(demoEmail: string) {
    setBusy(true);
    setError(null);
    try {
      await login(demoEmail, "TwiggyDemo@2026");
      navigate("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Demo login failed. Ensure DB is seeded.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-orange-50 via-[#faf8f5] to-amber-50 p-4">
      <div className="grid w-full max-w-4xl overflow-hidden rounded-3xl border border-stone-200 bg-white shadow-xl md:grid-cols-5">
        {/* Left brand / value-prop panel */}
        <div className="flex flex-col justify-between bg-gradient-to-br from-stone-900 via-stone-900 to-orange-950 p-7 text-white md:col-span-2">
          <div>
            <div className="flex items-center gap-2.5">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-twiggy shadow-md">
                <UtensilsCrossed className="h-5 w-5" />
              </span>
              <div>
                <h1 className="text-lg font-extrabold tracking-tight">Twiggy Genie</h1>
                <p className="text-[11px] text-orange-200">Order food over AI &amp; MCP</p>
              </div>
            </div>

            <h2 className="mt-8 text-2xl font-bold leading-snug">
              Crave in English or Hinglish.{" "}
              <span className="text-orange-400">Ordered safely every time.</span>
            </h2>

            <ul className="mt-6 space-y-3 text-xs text-stone-300">
              <li className="flex items-start gap-2.5">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                <span>
                  <strong className="text-white">Code-enforced guardrails</strong> block allergen,
                  diet &amp; closed-restaurant orders even under prompt injections.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <PlugZap className="mt-0.5 h-4 w-4 shrink-0 text-orange-400" />
                <span>
                  <strong className="text-white">Remote MCP Server (/mcp)</strong> ready for Claude
                  Desktop, Cursor, and MCP Inspector.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                <span>
                  <strong className="text-white">Streaming Genie agent</strong> with visible tool
                  traces, preview confirmation, and live order tracking.
                </span>
              </li>
            </ul>
          </div>

          <div className="mt-8 rounded-2xl border border-white/15 bg-white/10 p-3.5 text-xs">
            <p className="font-semibold text-orange-200">Quick demo logins</p>
            <div className="mt-2 flex flex-col gap-1.5">
              <button
                type="button"
                disabled={busy}
                onClick={() => void demoSignIn("demo.veg@twiggy.dev")}
                className="rounded-lg bg-white/15 px-3 py-1.5 text-left font-medium text-white hover:bg-white/25 transition"
              >
                Aarav · Bengaluru · Veg · No Peanut
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void demoSignIn("demo.jain@twiggy.dev")}
                className="rounded-lg bg-white/15 px-3 py-1.5 text-left font-medium text-white hover:bg-white/25 transition"
              >
                Diya · Mumbai · Jain · No Gluten
              </button>
            </div>
          </div>
        </div>

        {/* Right form panel */}
        <div className="p-7 md:col-span-3">
          <div className="inline-flex rounded-xl bg-stone-100 p-1">
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setError(null);
              }}
              className={`rounded-lg px-4 py-1.5 text-sm font-semibold transition ${
                mode === "login" ? "bg-white text-stone-900 shadow-xs" : "text-stone-500"
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("signup");
                setError(null);
              }}
              className={`rounded-lg px-4 py-1.5 text-sm font-semibold transition ${
                mode === "signup" ? "bg-white text-stone-900 shadow-xs" : "text-stone-500"
              }`}
            >
              Create Account
            </button>
          </div>

          <form onSubmit={(e) => void handleSubmit(e)} className="mt-5 space-y-3.5">
            {mode === "signup" && (
              <div>
                <label className="text-xs font-semibold text-stone-700">Full Name</label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Abhishek Sharma"
                  className="mt-1 w-full rounded-xl border border-stone-200 px-3.5 py-2.5 text-sm outline-none focus:border-twiggy focus:ring-2 focus:ring-orange-100"
                />
              </div>
            )}

            <div>
              <label className="text-xs font-semibold text-stone-700">Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="mt-1 w-full rounded-xl border border-stone-200 px-3.5 py-2.5 text-sm outline-none focus:border-twiggy focus:ring-2 focus:ring-orange-100"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-stone-700">Password</label>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 6 characters"
                className="mt-1 w-full rounded-xl border border-stone-200 px-3.5 py-2.5 text-sm outline-none focus:border-twiggy focus:ring-2 focus:ring-orange-100"
              />
            </div>

            {mode === "signup" && (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-semibold text-stone-700">City</label>
                    <select
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-stone-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-twiggy"
                    >
                      {CITIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-stone-700">
                      Default Budget (₹)
                    </label>
                    <input
                      type="number"
                      min={100}
                      max={50000}
                      value={budget}
                      onChange={(e) => setBudget(Number(e.target.value) || 500)}
                      className="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2.5 text-sm outline-none focus:border-twiggy"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-xs font-semibold text-stone-700">Delivery Address</label>
                  <input
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="Street, area, landmark"
                    className="mt-1 w-full rounded-xl border border-stone-200 px-3.5 py-2.5 text-sm outline-none focus:border-twiggy"
                  />
                </div>

                <div>
                  <label className="text-xs font-semibold text-stone-700">Diet Preference</label>
                  <div className="mt-1.5 grid grid-cols-4 gap-1.5">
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
                  <label className="text-xs font-semibold text-stone-700">
                    Allergens to block (strict code guardrails)
                  </label>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {KNOWN_ALLERGENS.map((a) => {
                      const active = allergens.includes(a);
                      return (
                        <button
                          key={a}
                          type="button"
                          onClick={() => toggleAllergen(a)}
                          className={`rounded-full border px-3 py-1 text-xs font-medium capitalize transition ${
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
              </>
            )}

            {error && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-xl bg-twiggy py-3 text-sm font-bold text-white shadow-sm hover:bg-twiggy-dark disabled:opacity-50 transition"
            >
              {busy ? "Please wait..." : mode === "login" ? "Sign In →" : "Create Account →"}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
