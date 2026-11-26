# MCP Guardian — Intent Firewall for Tangem MCP

> **Your AI can suggest transactions. Guardian makes sure they match what you actually intended.**

MCP Guardian is a deterministic preflight intent firewall for AI-assisted wallet interactions built for the **Tangem MCP** ecosystem (`https://mcp.tangem.org/mcp`).

Tangem's `transactions__send_transaction` tool intentionally does not validate `toAddress`, `amount`, or balance server-side—relying on the user to catch discrepancies on mobile before tapping their Tangem card. MCP Guardian locks the user's original intent immutably and runs deterministic rules against every AI-proposed transaction **before** forwarding a request to Tangem MCP.

---

## Key Features

- **Deterministic Policy Engine (`PASS` / `WARN` / `BLOCK`)** — Pure TypeScript rules using exact decimal arithmetic (`decimal.js`), CAIP-2 chain IDs, CAIP-19 token contract identity, and structured `ReasonCode`s. An LLM never decides or overrides a verdict.
- **Stealth Attack Detection**
  - **Address Poisoning (Lookalike Diffing):** Flags vanity addresses sharing the same prefix/suffix (`0x71C4...9A21`) and highlights the altered middle bytes in the UI.
  - **Spoofed Token Contracts:** Compares full CAIP-19 asset identity, blocking fake `USDC` contracts with identical tickers.
  - **Swap Payout Hijacking & Slippage Guards:** Verifies `outputAssetId`, `payoutAddress`, and `maxSlippageBps` against `express__exchange_intent_create`.
  - **Privileged Action Blocking:** Blocks unexpected `approve`, `permit`, arbitrary `calldata`, and dangerous unmapped MCP parameters.
- **TOCTOU & Replay Protection** — Binds locked intents to single-use TTLs (`LOCKED` → `CONSUMED`) and server-side canonical SHA-256 `intentHash` + `proposalHash` verification at handoff.
- **Live Tangem MCP + OAuth 2.1 (CIMD + PKCE `S256`)** — Includes a server-side Streamable HTTP MCP client (`lib/tangem/client.ts`), OAuth 2.1 Client ID Metadata Document (`/api/oauth/client-metadata.json`), live `wallets__get_tokens` / `transactions__get_balances` / `transactions__send_transaction` / `transactions__get_transaction_status`, plus an explicit `DEMO MODE` fallback.
- **Tangem Tap-Verification Checklist & Audit Receipts** — Displays the exact 4 values to verify on mobile before physically tapping your Tangem card, and records non-sensitive copyable security receipts.

---

## Quick Start

```bash
pnpm install
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000).

### Run Tests & Lint

```bash
node --test lib/guardian/engine.test.ts
pnpm lint
pnpm build
```

### Connect a Live Tangem Wallet (OAuth 2.1 CIMD)

Tangem's OAuth server (`https://authentication.tangem.org`) uses **Client ID Metadata Documents (CIMD)** (`client_id_metadata_document_supported: true`), which requires a public HTTPS URL hosting `/api/oauth/client-metadata.json`:

1. Deploy this repo to Vercel **or** run an HTTPS tunnel (e.g. `npx cloudflared tunnel --url http://localhost:3000`).
2. Open the HTTPS URL and click **Connect Live Tangem** on the Dashboard.
3. Approve in Tangem (enable address sharing in the Tangem app for live balances and `fromAddress`).

---

## Architecture & Spec

See [docs/spec.md](./docs/spec.md) for the full product & technical specification.

### Security Boundaries

- Never requests or stores private keys or recovery phrases.
- Never attempts automatic signing or bypasses Tangem's physical NFC card approval.
- Keeps OAuth tokens strictly server-side in `HttpOnly` cookies (never in `localStorage` or browser bundles).
- Never allows an LLM to override a `BLOCK` verdict.
