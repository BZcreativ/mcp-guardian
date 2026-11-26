"use client";

import { useState } from "react";
import { Copy, Check, FileText } from "lucide-react";
import type { AuditReceipt } from "@/types/guardian";
import { formatReceiptText } from "@/lib/audit";

export function SecurityReceipt({ receipt }: { receipt: AuditReceipt }) {
  const [copied, setCopied] = useState(false);
  const text = formatReceiptText(receipt);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // clipboard fallback ignored
    }
  };

  return (
    <div className="rounded-xl border border-white/10 bg-[#0d1118] p-4">
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <FileText className="h-4 w-4 text-zinc-400" />
          <h3 className="text-sm font-semibold text-white">
            Security Audit Receipt
          </h3>
          <span className="rounded bg-white/5 px-2 py-0.5 font-mono text-xs text-zinc-400">
            {receipt.id}
          </span>
        </div>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-xs font-medium text-zinc-200 transition hover:bg-white/10"
        >
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5 text-emerald-400" />
              Copied
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" />
              Copy Receipt
            </>
          )}
        </button>
      </div>

      <pre className="overflow-x-auto rounded-lg border border-white/5 bg-black/50 p-3 font-mono text-xs leading-relaxed text-zinc-300">
        {text}
      </pre>
    </div>
  );
}
