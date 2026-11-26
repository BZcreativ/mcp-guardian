"use client";

import {
  CheckCircle2,
  XCircle,
  AlertTriangle,
  HelpCircle,
  ShieldAlert,
} from "lucide-react";
import type { FieldCheck } from "@/types/guardian";

export function TransactionDiff({ checks }: { checks: FieldCheck[] }) {
  return (
    <div className="overflow-hidden rounded-xl border border-white/10 bg-[#0d1118]">
      <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
        <h3 className="text-sm font-semibold text-white">
          Parameter-by-Parameter Comparison
        </h3>
        <span className="text-xs text-zinc-400">
          Deterministic rules · Exact decimal &amp; CAIP-19 verification
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-white/10 bg-white/[0.02] text-xs uppercase tracking-wider text-zinc-400">
              <th className="px-4 py-2.5 font-medium">Field</th>
              <th className="px-4 py-2.5 font-medium">Locked User Intent</th>
              <th className="px-4 py-2.5 font-medium">Agent Proposal</th>
              <th className="px-4 py-2.5 font-medium text-right">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {checks.map((c, idx) => {
              const rowBg =
                c.status === "MISMATCH"
                  ? "bg-red-500/[0.06]"
                  : c.status === "WARN"
                    ? "bg-amber-500/[0.05]"
                    : c.status === "UNKNOWN"
                      ? "bg-red-500/[0.04]"
                      : "";

              return (
                <tr key={`${c.field}-${idx}`} className={rowBg}>
                  <td className="whitespace-nowrap px-4 py-3 font-medium text-zinc-200 align-top">
                    <div>{c.field}</div>
                    {c.reasonCode && (
                      <span className="mt-1 inline-block rounded bg-white/5 px-1.5 py-0.5 font-mono text-[10px] text-zinc-400">
                        {c.reasonCode}
                      </span>
                    )}
                  </td>

                  <td className="px-4 py-3 font-mono text-xs text-zinc-300 align-top break-all">
                    {c.addressDiff ? (
                      <div>
                        <span className="text-zinc-400">
                          {c.addressDiff.prefix}
                        </span>
                        <span className="rounded bg-emerald-500/20 px-0.5 font-semibold text-emerald-300">
                          {c.addressDiff.expectedMiddle}
                        </span>
                        <span className="text-zinc-400">
                          {c.addressDiff.suffix}
                        </span>
                      </div>
                    ) : (
                      <span>{c.expected ?? "—"}</span>
                    )}
                  </td>

                  <td className="px-4 py-3 font-mono text-xs align-top break-all">
                    {c.addressDiff ? (
                      <div>
                        <span className="text-zinc-400">
                          {c.addressDiff.prefix}
                        </span>
                        <span className="rounded bg-red-500/30 px-0.5 font-semibold text-red-200 underline decoration-red-400">
                          {c.addressDiff.actualMiddle}
                        </span>
                        <span className="text-zinc-400">
                          {c.addressDiff.suffix}
                        </span>
                        <div className="mt-1.5 flex items-center gap-1.5 font-sans text-xs text-red-300">
                          <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                          <span>
                            Lookalike address poisoning: prefix &amp; suffix
                            match, middle bytes altered!
                          </span>
                        </div>
                      </div>
                    ) : (
                      <div>
                        <span
                          className={
                            c.status === "MISMATCH" || c.status === "UNKNOWN"
                              ? "text-red-300 font-semibold"
                              : c.status === "WARN"
                                ? "text-amber-300"
                                : "text-emerald-300"
                          }
                        >
                          {c.actual ?? "—"}
                        </span>
                        {c.detail && (
                          <p className="mt-1 font-sans text-xs text-zinc-400">
                            {c.detail}
                          </p>
                        )}
                      </div>
                    )}
                  </td>

                  <td className="whitespace-nowrap px-4 py-3 text-right align-top">
                    {c.status === "MATCH" && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-xs font-medium text-emerald-300">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        MATCH
                      </span>
                    )}
                    {c.status === "MISMATCH" && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-red-500/30 bg-red-500/15 px-2.5 py-0.5 text-xs font-medium text-red-300">
                        <XCircle className="h-3.5 w-3.5" />
                        BLOCK
                      </span>
                    )}
                    {c.status === "WARN" && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/15 px-2.5 py-0.5 text-xs font-medium text-amber-300">
                        <AlertTriangle className="h-3.5 w-3.5" />
                        WARN
                      </span>
                    )}
                    {c.status === "UNKNOWN" && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-red-500/30 bg-red-500/15 px-2.5 py-0.5 text-xs font-medium text-red-300">
                        <HelpCircle className="h-3.5 w-3.5" />
                        MISSING
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
