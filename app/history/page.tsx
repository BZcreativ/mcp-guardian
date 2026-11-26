"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Trash2,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import type { Verdict } from "@/types/guardian";
import {
  clearReceipts,
  getServerReceiptsSnapshot,
  loadReceipts,
  subscribeReceipts,
} from "@/lib/audit";
import { SecurityReceipt } from "@/components/SecurityReceipt";

export default function HistoryPage() {
  const receipts = useSyncExternalStore(
    subscribeReceipts,
    loadReceipts,
    getServerReceiptsSnapshot
  );
  const [filter, setFilter] = useState<"ALL" | Verdict>("ALL");
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const filtered =
    filter === "ALL"
      ? receipts
      : receipts.filter((r) => r.inspection.verdict === filter);

  const handleClear = () => {
    clearReceipts();
    setExpandedId(null);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">
            Audit History
          </h1>
          <p className="mt-1 text-sm text-zinc-400">
            Non-sensitive local security receipts with canonical hashes and
            deterministic reason codes.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex rounded-lg border border-white/10 bg-[#0d1118] p-1 text-xs">
            {(["ALL", "PASS", "WARN", "BLOCK"] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setFilter(tab)}
                className={`rounded-md px-3 py-1 font-medium transition ${
                  filter === tab
                    ? "bg-white/10 text-white"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                {tab}
              </button>
            ))}
          </div>

          {receipts.length > 0 && (
            <button
              type="button"
              onClick={handleClear}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-zinc-400 transition hover:text-red-300"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear
            </button>
          )}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-white/10 bg-[#0d1118] py-14 text-center text-sm text-zinc-400">
          No matching receipts found.{" "}
          <Link href="/inspect" className="text-emerald-400 underline">
            Run an inspection
          </Link>{" "}
          to record a receipt.
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((r) => {
            const expanded = expandedId === r.id;
            return (
              <div
                key={r.id}
                className="overflow-hidden rounded-xl border border-white/10 bg-[#0d1118]"
              >
                <button
                  type="button"
                  onClick={() => setExpandedId(expanded ? null : r.id)}
                  className="flex w-full flex-wrap items-center justify-between gap-3 px-4 py-3.5 text-left transition hover:bg-white/[0.02]"
                >
                  <div className="flex items-center gap-3">
                    {r.inspection.verdict === "PASS" ? (
                      <CheckCircle2 className="h-5 w-5 text-emerald-400" />
                    ) : r.inspection.verdict === "WARN" ? (
                      <AlertTriangle className="h-5 w-5 text-amber-400" />
                    ) : (
                      <XCircle className="h-5 w-5 text-red-400" />
                    )}
                    <div>
                      <div className="text-sm font-semibold text-white">
                        {r.rawInstruction}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-2 font-mono text-[11px] text-zinc-500">
                        <span>{r.id}</span>
                        <span>·</span>
                        <span>{new Date(r.createdAt).toLocaleString()}</span>
                        <span>·</span>
                        <span>{r.proposal.rawMcpTool}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                        r.inspection.verdict === "PASS"
                          ? "bg-emerald-500/15 text-emerald-300"
                          : r.inspection.verdict === "WARN"
                            ? "bg-amber-500/15 text-amber-300"
                            : "bg-red-500/15 text-red-300"
                      }`}
                    >
                      {r.inspection.verdict}
                    </span>
                    <span className="rounded bg-white/5 px-2 py-0.5 text-[11px] text-zinc-400">
                      {r.tangemSubmitted ? "Submitted (Demo)" : "Not Submitted"}
                    </span>
                    {expanded ? (
                      <ChevronUp className="h-4 w-4 text-zinc-500" />
                    ) : (
                      <ChevronDown className="h-4 w-4 text-zinc-500" />
                    )}
                  </div>
                </button>

                {expanded && (
                  <div className="border-t border-white/10 bg-black/20 p-4">
                    <SecurityReceipt receipt={r} />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
