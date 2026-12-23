import { useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  ArrowRight,
  BarChart3,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";

export default function Login() {
  const navigate = useNavigate();
  const location = useLocation();
  const { login, loading, error } = useAuth();
  const loginNotice = location.state?.loginNotice;

  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();
    try {
      const { user } = await login(identifier.trim(), password);
      navigate(
        user?.role?.name?.toLowerCase() === "user" ? "/" : "/dashboard",
        { replace: true },
      );
    } catch {
      // AuthContext exposes the login error through the Redux state.
    }
  };

  return (
    <main className="relative min-h-screen overflow-hidden bg-slate-950 text-slate-900">
      <div
        aria-hidden="true"
        className="login-background-motion absolute inset-0 bg-[radial-gradient(circle_at_15%_15%,rgba(234,88,12,0.32),transparent_34%),radial-gradient(circle_at_85%_80%,rgba(79,70,229,0.28),transparent_32%),radial-gradient(circle_at_50%_50%,rgba(14,165,233,0.14),transparent_38%)]"
      />
      <div
        aria-hidden="true"
        className="login-grid-motion absolute inset-0 opacity-20"
        style={{
          backgroundImage:
            "linear-gradient(rgba(255,255,255,.08) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.08) 1px, transparent 1px)",
          backgroundSize: "48px 48px",
        }}
      />
      <div
        aria-hidden="true"
        className="login-orb-one absolute -left-24 top-[15%] h-72 w-72 rounded-full bg-orange-500/20 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="login-orb-two absolute -right-24 bottom-[10%] h-80 w-80 rounded-full bg-indigo-500/25 blur-3xl"
      />

      <div className="relative mx-auto grid min-h-screen max-w-[1440px] lg:grid-cols-[0.9fr_1.1fr]">
        <section className="hidden flex-col justify-between p-12 text-white lg:flex xl:p-16">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-orange-500 text-lg font-black shadow-lg shadow-orange-950/40">
              V
            </div>
            <div>
              <p className="text-lg font-bold tracking-tight">Valasys</p>
              <p className="text-xs text-slate-400">Business workspace</p>
            </div>
          </div>

          <div className="max-w-xl">
            <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-semibold text-orange-200">
              <BarChart3 size={14} />
              One secure workspace
            </div>
            <h1 className="text-5xl font-bold leading-[1.08] tracking-tight xl:text-6xl">
              Your team’s work,
              <span className="block text-orange-400">all in one view.</span>
            </h1>
            <p className="mt-6 max-w-lg text-base leading-7 text-slate-300">
              Access prospects, campaigns, quality workflows and team performance
              with permissions tailored to your role.
            </p>
          </div>

          <div className="grid max-w-lg grid-cols-3 gap-3">
            {["Secure access", "Role-based views", "Live operations"].map((label) => (
              <div
                key={label}
                className="rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3 text-xs font-medium text-slate-300 backdrop-blur"
              >
                <ShieldCheck size={15} className="mb-2 text-orange-400" />
                {label}
              </div>
            ))}
          </div>
        </section>

        <section className="flex min-h-screen items-center justify-center p-5 sm:p-8 lg:p-12">
          <div className="w-full max-w-md rounded-[2rem] border border-white/70 bg-white/95 p-6 shadow-2xl shadow-black/30 backdrop-blur-xl sm:p-10">
            <div className="mb-8 flex items-center justify-between lg:hidden">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-orange-500 font-black text-white">
                  V
                </div>
                <span className="font-bold text-slate-900">Valasys</span>
              </div>
              <ShieldCheck size={20} className="text-orange-500" />
            </div>

            <div>
              <p className="text-sm font-semibold uppercase tracking-[0.18em] text-orange-600">
                Welcome back
              </p>
              <h2 className="mt-2 text-3xl font-bold tracking-tight text-slate-950">
                Sign in to your workspace
              </h2>
              <p className="mt-3 text-sm leading-6 text-slate-500">
                Use your email address or username and password.
              </p>
            </div>

            <form onSubmit={handleSubmit} className="mt-8 space-y-5">
              {loginNotice && (
                <div
                  role="status"
                  className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700"
                >
                  {loginNotice}
                </div>
              )}

              <label className="block">
                <span className="mb-2 block text-sm font-semibold text-slate-700">
                  Email or username
                </span>
                <div className="relative">
                  <UserRound
                    size={18}
                    className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"
                  />
                  <input
                    type="text"
                    value={identifier}
                    onChange={(event) => setIdentifier(event.target.value)}
                    placeholder="name@company.com or username"
                    autoComplete="username"
                    required
                    className="min-h-12 w-full rounded-xl border border-slate-300 bg-slate-50 py-3 pl-11 pr-4 text-sm text-slate-950 outline-none transition placeholder:text-slate-400 focus:border-orange-500 focus:bg-white focus:ring-4 focus:ring-orange-100"
                  />
                </div>
              </label>

              <label className="block">
                <span className="mb-2 block text-sm font-semibold text-slate-700">
                  Password
                </span>
                <div className="relative">
                  <Lock
                    size={18}
                    className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"
                  />
                  <input
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    placeholder="Enter your password"
                    autoComplete="current-password"
                    required
                    className="min-h-12 w-full rounded-xl border border-slate-300 bg-slate-50 py-3 pl-11 pr-12 text-sm text-slate-950 outline-none transition placeholder:text-slate-400 focus:border-orange-500 focus:bg-white focus:ring-4 focus:ring-orange-100"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((current) => !current)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    aria-pressed={showPassword}
                    className="absolute inset-y-0 right-0 flex items-center px-4 text-slate-400 transition hover:text-orange-600 focus:outline-none focus-visible:text-orange-600"
                  >
                    {showPassword ? <EyeOff size={20} /> : <Eye size={20} />}
                  </button>
                </div>
              </label>

              {error && (
                <div
                  role="alert"
                  className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700"
                >
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="group flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-orange-600 px-5 py-3 text-sm font-bold text-white shadow-lg shadow-orange-200 transition hover:bg-orange-700 focus:outline-none focus-visible:ring-4 focus-visible:ring-orange-200 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {loading ? (
                  <>
                    <Loader2 size={18} className="animate-spin" />
                    Signing in…
                  </>
                ) : (
                  <>
                    Sign in
                    <ArrowRight
                      size={18}
                      className="transition-transform group-hover:translate-x-1"
                    />
                  </>
                )}
              </button>
            </form>

            <div className="mt-8 flex items-center justify-center gap-2 text-xs text-slate-400">
              <ShieldCheck size={15} className="text-orange-500" />
              Protected by role-based access
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
