"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import {
  ShieldCheck,
  ShieldAlert,
  AlertTriangle,
  ArrowRight,
  Wallet,
  Cpu,
  CheckCircle2,
  XCircle,
  Sparkles,
} from "lucide-react";
import type { WalletSnapshot } from "@/types/guardian";
import {
  getServerReceiptsSnapshot,
  loadReceipts,
  subscribeReceipts,
} from "@/lib/audit";
import { DEMO_SCENARIOS } from "@/lib/guardian/scenarios";
import {
  DEMO_WALLET_SNAPSHOT,
  DISCOVERED_TANGEM_TOOLS,
} from "@/lib/tangem/adapter";

export default function DashboardPage() {
  const receipts = useSyncExternalStore(
    subscribeReceipts,
    loadReceipts,
    getServerReceiptsSnapshot
  );
  const [wallet, setWallet] = useState<WalletSnapshot>(DEMO_WALLET_SNAPSHOT);
  const [oauthReady, setOauthReady] = useState(false);
  const [showConnectHelp, setShowConnectHelp] = useState(false);
  const [showTools, setShowTools] = useState(false);

  useEffect(() => {
    fetch("/api/wallet")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.wallet) setWallet(data.wallet);
        if (typeof data?.oauthReady === "boolean")
          setOauthReady(data.oauthReady);
      })
      .catch(() => {});
  }, []);

  const handleDisconnect = async () => {
    await fetch("/api/oauth/logout", { method: "POST" });
    window.location.reload();
  };

  const passCount = receipts.filter(
    (r) => r.inspection.verdict === "PASS"
  ).length;
  const warnCount = receipts.filter(
    (r) => r.inspection.verdict === "WARN"
  ).length;
  const blockCount = receipts.filter(
    (r) => r.inspection.verdict === "BLOCK"
  ).length;

  return (
    <div className="space-y-6">
      {/* Hero Banner */}
      <section className="rounded-2xl border border-white/10 bg-gradient-to-br from-[#0f1623] via-[#0d1118] to-[#090c12] p-6 sm:p-8">
        <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
          <div className="max-w-2xl space-y-2.5">
            <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-300">
              <ShieldCheck className="h-3.5 w-3.5" />
              Deterministic Intent Firewall for Tangem MCP
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
              Your AI can suggest transactions. Guardian makes sure they match
              what you actually intended.
            </h1>
            <p className="text-sm leading-relaxed text-zinc-400">
              Tangem&apos;s{" "}
              <code className="rounded bg-white/5 px-1.5 py-0.5 font-mono text-xs text-zinc-200">
                transactions__send_transaction
              </code>{" "}
              does not validate{" "}
              <code className="font-mono text-xs text-zinc-300">toAddress</code>
              ,{" "}
              <code className="font-mono text-xs text-zinc-300">amount</code>,
              or balance server-side. Guardian locks your original intent and
              blocks mismatches, address poisoning, spoofed contracts, and
              replay loops before Tangem handoff.
            </p>
          </div>

          <div className="flex shrink-0 flex-col gap-2.5 sm:flex-row lg:flex-col">
            <Link
              href="/inspect"
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 px-5 py-3 text-sm font-semibold text-black shadow-lg shadow-emerald-500/20 transition hover:bg-emerald-400"
            >
              <span>Inspect Transaction</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/history"
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/5 px-5 py-2.5 text-sm font-medium text-zinc-200 transition hover:bg-white/10"
            >
              View Audit Receipts ({receipts.length})
            </Link>
          </div>
        </div>
      </section>

      {/* Stats Row */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-emerald-500/20 bg-[#0d1118] p-4">
          <div className="flex items-center justify-between text-xs font-medium text-zinc-400">
            <span>PASS Verdicts</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          </div>
          <p className="mt-2 text-3xl font-bold text-emerald-400">
            {passCount}
          </p>
          <p className="mt-1 text-xs text-zinc-500">
            Exact matches permitted for Tangem handoff
          </p>
        </div>

        <div className="rounded-xl border border-amber-500/20 bg-[#0d1118] p-4">
          <div className="flex items-center justify-between text-xs font-medium text-zinc-400">
            <span>WARN Verdicts</span>
            <AlertTriangle className="h-4 w-4 text-amber-400" />
          </div>
          <p className="mt-2 text-3xl font-bold text-amber-400">{warnCount}</p>
          <p className="mt-1 text-xs text-zinc-500">
            Non-critical anomalies requiring explicit review
          </p>
        </div>

        <div className="rounded-xl border border-red-500/20 bg-[#0d1118] p-4">
          <div className="flex items-center justify-between text-xs font-medium text-zinc-400">
            <span>BLOCK Verdicts</span>
            <ShieldAlert className="h-4 w-4 text-red-400" />
          </div>
          <p className="mt-2 text-3xl font-bold text-red-400">{blockCount}</p>
          <p className="mt-1 text-xs text-zinc-500">
            Mismatches stopped before calling Tangem MCP
          </p>
        </div>
      </section>

      {/* Wallet & MCP Status + Quick Scenarios */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-5">
        {/* Wallet Status */}
        <div className="space-y-4 rounded-xl border border-white/10 bg-[#0d1118] p-5 lg:col-span-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-zinc-200">
                <Wallet className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-white">
                  {wallet.label}
                </h2>
                <p className="font-mono text-xs text-zinc-400">
                  {wallet.walletId}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {wallet.mode === "LIVE_MCP" ? (
                <>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-300">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                    LIVE TANGEM MCP
                  </span>
                  <button
                    type="button"
                    onClick={handleDisconnect}
                    className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] text-zinc-300 hover:bg-white/10"
                  >
                    Disconnect
                  </button>
                </>
              ) : (
                <>
                  <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-[11px] font-medium text-amber-300">
                    DEMO WALLET DATA
                  </span>
                  {oauthReady ? (
                    <a
                      href="/api/oauth/login"
                      className="rounded-lg bg-emerald-500 px-3 py-1 text-[11px] font-semibold text-black transition hover:bg-emerald-400"
                    >
                      Connect Live Tangem
                    </a>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setShowConnectHelp((v) => !v)}
                      className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-[11px] font-semibold text-emerald-300 transition hover:bg-emerald-500/20"
                    >
                      Connect Live Tangem
                    </button>
                  )}
                </>
              )}
            </div>
          </div>

          {showConnectHelp && wallet.mode !== "LIVE_MCP" && (
            <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/5 p-3.5 text-xs text-zinc-300 space-y-2">
              <div className="font-semibold text-emerald-300">
                Enable Live Tangem OAuth 2.1 (CIMD)
              </div>
              <p className="text-zinc-400">
                Tangem&apos;s OAuth server requires an HTTPS{" "}
                <code className="font-mono text-zinc-200">client_id</code>{" "}
                metadata URL (already served at{" "}
                <code className="font-mono text-zinc-200">
                  /api/oauth/client-metadata.json
                </code>
                ). To connect your real Tangem wallet:
              </p>
              <ol className="list-decimal pl-4 space-y-1 text-zinc-300">
                <li>
                  Expose this app over HTTPS (deploy to Vercel, or run{" "}
                  <code className="rounded bg-black/50 px-1.5 py-0.5 font-mono text-[11px] text-emerald-300">
                    cloudflared tunnel --url http://localhost:3000
                  </code>
                  ).
                </li>
                <li>
                  Set{" "}
                  <code className="rounded bg-black/50 px-1.5 py-0.5 font-mono text-[11px] text-emerald-300">
                    NEXT_PUBLIC_APP_URL=https://your-url
                  </code>{" "}
                  and open that HTTPS URL — then click{" "}
                  <strong>Connect Live Tangem</strong>.
                </li>
              </ol>
            </div>
          )}

          <p className="rounded-lg border border-white/5 bg-white/[0.02] px-3 py-2 text-xs text-zinc-400">
            {wallet.note}
          </p>

          <div className="divide-y divide-white/5 rounded-lg border border-white/10 bg-black/30">
            {wallet.balances.map((b) => (
              <div
                key={b.assetId}
                className="flex items-center justify-between px-3.5 py-2.5 text-sm"
              >
                <div>
                  <span className="font-semibold text-white">{b.symbol}</span>
                  <span className="ml-2 text-xs text-zinc-400">
                    {b.network}
                  </span>
                </div>
                <div className="text-right font-mono">
                  <div className="text-xs font-medium text-zinc-100">
                    {b.balance} {b.symbol}
                  </div>
                  {b.usdValue && (
                    <div className="text-[11px] text-zinc-500">
                      {b.usdValue}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Discovered Tangem MCP Tools Toggle */}
          <div className="pt-1">
            <button
              type="button"
              onClick={() => setShowTools((v) => !v)}
              className="inline-flex items-center gap-2 text-xs font-medium text-emerald-400 hover:text-emerald-300"
            >
              <Cpu className="h-3.5 w-3.5" />
              {showTools ? "Hide" : "Show"} {DISCOVERED_TANGEM_TOOLS.length}{" "}
              Verified Tangem MCP Tools ({wallet.mcpEndpoint})
            </button>

            {showTools && (
              <div className="mt-3 grid max-h-56 grid-cols-1 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-2">
                {DISCOVERED_TANGEM_TOOLS.map((t) => (
                  <div
                    key={t.name}
                    className="rounded-lg border border-white/5 bg-black/40 p-2"
                  >
                    <div className="flex items-center justify-between gap-1">
                      <code className="truncate font-mono text-[11px] text-zinc-200">
                        {t.name}
                      </code>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                          t.kind === "write"
                            ? "bg-red-500/15 text-red-300"
                            : "bg-emerald-500/15 text-emerald-300"
                        }`}
                      >
                        {t.kind}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] leading-snug text-zinc-500">
                      {t.summary}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* One-Click Demo Scenarios */}
        <div className="space-y-3 rounded-xl border border-white/10 bg-[#0d1118] p-5 lg:col-span-2">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-emerald-400" />
            <h2 className="text-sm font-semibold text-white">
              Hackathon Demo Scenarios
            </h2>
          </div>
          <p className="text-xs text-zinc-400">
            Jump directly into the Transaction Inspector with a pre-loaded
            scenario:
          </p>

          <div className="space-y-2.5">
            {DEMO_SCENARIOS.map((s) => (
              <Link
                key={s.id}
                href={`/inspect?scenario=${s.id}`}
                className="block rounded-xl border border-white/10 bg-black/30 p-3 transition hover:border-white/25 hover:bg-white/[0.04]"
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      s.expectedVerdict === "PASS"
                        ? "bg-emerald-500/15 text-emerald-300"
                        : "bg-red-500/15 text-red-300"
                    }`}
                  >
                    {s.tag}
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 text-zinc-500" />
                </div>
                <div className="mt-1.5 text-xs font-semibold text-white">
                  {s.title}
                </div>
                <p className="mt-0.5 text-[11px] leading-snug text-zinc-400">
                  {s.subtitle}
                </p>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Recent Inspections */}
      <section className="rounded-xl border border-white/10 bg-[#0d1118] p-5">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-white">
            Recent Inspections
          </h2>
          <Link
            href="/history"
            className="text-xs font-medium text-emerald-400 hover:text-emerald-300"
          >
            View all →
          </Link>
        </div>

        {receipts.length === 0 ? (
          <div className="rounded-lg border border-dashed border-white/10 py-8 text-center text-xs text-zinc-500">
            No inspections yet. Run one of the scenarios in the{" "}
            <Link href="/inspect" className="text-emerald-400 underline">
              Transaction Inspector
            </Link>{" "}
            to generate your first security receipt.
          </div>
        ) : (
          <div className="divide-y divide-white/5">
            {receipts.slice(0, 5).map((r) => (
              <div
                key={r.id}
                className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
              >
                <div className="flex items-center gap-2.5">
                  {r.inspection.verdict === "PASS" ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                  ) : r.inspection.verdict === "WARN" ? (
                    <AlertTriangle className="h-4 w-4 text-amber-400" />
                  ) : (
                    <XCircle className="h-4 w-4 text-red-400" />
                  )}
                  <div>
                    <span className="font-medium text-zinc-100">
                      {r.rawInstruction}
                    </span>
                    <span className="ml-2 font-mono text-[11px] text-zinc-500">
                      {r.id}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-zinc-500">
                    {new Date(r.createdAt).toLocaleTimeString()}
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      r.inspection.verdict === "PASS"
                        ? "bg-emerald-500/15 text-emerald-300"
                        : r.inspection.verdict === "WARN"
                          ? "bg-amber-500/15 text-amber-300"
                          : "bg-red-500/15 text-red-300"
                    }`}
                  >
                    {r.inspection.verdict}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
