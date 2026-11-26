# MCP Guardian — Product & Technical Specification

> **Tagline:** Your AI can suggest transactions. Guardian makes sure they match what you actually intended.
>
> **Product category:** AI security / Web3 / self-custody  
> **Target:** Tangem MCP hackathon MVP  
> **Build target:** 60 minutes

## 1. Product vision

MCP Guardian is an intent firewall for AI-assisted wallet interactions. It compares a user's original transaction instruction with the transaction proposed by an AI agent, then decides whether the proposal matches the user's intent before forwarding a request to Tangem MCP.

### Problem

A user might ask an AI agent:

> Send 20 USDC to Alice on Base.

But the agent might construct a different request, such as sending 200 USDC to an unfamiliar address on Ethereum. A user may miss the discrepancy when reviewing complex transaction details.

Tangem's own approval process remains the final authorisation step. Guardian adds a preflight check; it does not sign transactions or replace Tangem's physical approval flow.

### Solution

Compare three things:

1. What the user originally requested.
2. What the AI agent actually proposes.
3. What the app is about to send to Tangem.

Guardian returns one of three verdicts:

| Verdict | Meaning | Behaviour |
|---|---|---|
| **PASS** | Required parameters match the locked intent and checks are complete. | Permit the app to offer a Tangem handoff. |
| **WARN** | No hard mismatch, but a non-critical detail needs review. | Explain the uncertainty and require explicit review. |
| **BLOCK** | A hard mismatch exists or a critical parameter is missing. | Do not submit a transaction request. |

**Core differentiator:** Guardian does not merely ask whether a transaction looks suspicious. It asks whether the transaction is what the user actually asked for.

## 2. Target users

Primary users:
- Tangem wallet owners experimenting with AI agents or MCP-enabled applications.

Secondary users:
- AI agent developers.
- Web3 developers.
- Users who want additional transaction transparency.
- People experimenting with autonomous financial agents.

## 3. MVP scope

Build these features first:

| Feature | Description | Priority |
|---|---|---|
| Tangem connection | Connect to the user's authorised wallet through MCP (with explicit DEMO MODE fallback). | P0 |
| Trusted contacts | Minimal local alias registry (e.g. Alice -> verified address) so models never invent addresses. | P0 |
| Intent capture & lock | Convert instruction into structured fields, lock immutably with TTL and single-use state. | P0 |
| Transaction inspector | Compare locked intent with the proposed transaction, including lookalike address diffing. | P0 |
| Deterministic risk engine | Produce PASS, WARN or BLOCK with structured reason codes and balance sanity checks. | P0 |
| Security receipt | Record the comparison, canonical hashes, and reasons. | P0 |
| Tangem tap checklist & handoff | Show "verify before you tap" checklist and forward only a hash-verified, single-use PASS via discovered MCP tool/schema. | P1 |

Do not add portfolio analytics, token discovery, swap routing, background monitoring or a general-purpose chatbot to the one-hour MVP.

## 4. User flow

1. User connects Tangem through the supported MCP authorisation flow.
2. App displays connection status and, where available, read-only wallet information.
3. User enters a natural-language instruction.
4. App extracts structured fields and shows them to the user.
5. User confirms and locks the intent.
6. AI agent or demo flow produces a proposed transaction.
7. Guardian compares the proposal with the locked intent.
8. Guardian displays PASS, WARN or BLOCK with field-by-field explanations.
9. Guardian generates an audit receipt.
10. Only a permitted proposal can be handed off to Tangem; the user still reviews and physically approves it in Tangem.

### Example intent

User instruction:

> Send 20 USDC to Alice on Base.

Extracted fields:

| Field | Value |
|---|---|
| Action | Transfer |
| Asset | USDC (resolve to a chain-specific token identity) |
| Amount | 20 |
| Recipient | Alice's explicitly supplied or trusted-mapped address |
| Network | Base |

Alice's address must come from the user or an explicitly trusted source. Never let the model invent an address. Show the extracted intent to the user and lock it before inspection.

## 5. Transaction Inspector

This is the core product screen.

Example of a mismatched proposal:

| Field | Original intent | Agent proposal | Result |
|---|---|---|---|
| Amount | 20 USDC | 200 USDC | BLOCK — amount mismatch |
| Network | Base | Ethereum | BLOCK — network mismatch |
| Recipient | Alice's verified address | Unknown address | BLOCK or unresolved recipient |

Display a plain-language explanation:

> **Guardian blocked this request.** The proposed transaction differs from the user's original instructions. No Tangem transaction request was submitted.

The app must not imply that a transaction was blocked at the blockchain level if it was simply prevented from being submitted by Guardian.

## 6. Risk engine

Use deterministic rules, not an LLM's opinion, to make the final security decision. The LLM may extract intent and explain findings, but it cannot override the rules engine.

### Blocking rules

| Check | Condition | Reason Code | Decision |
|---|---|---|---|
| Action | Transfer changed into swap, or vice versa. | `ACTION_MISMATCH` | BLOCK |
| Privileged / unexpected action | Proposal attempts `approve`, `permit`, `setApprovalForAll`, arbitrary `calldata`, or an unpermitted write tool not in the locked intent. | `UNEXPECTED_PRIVILEGED_ACTION` | BLOCK |
| Amount | Proposed amount differs from the exact locked amount. | `AMOUNT_MISMATCH` | BLOCK |
| Recipient | Proposed recipient differs from the locked recipient (for swaps, recipient differs from the user's own wallet unless explicitly locked). | `RECIPIENT_MISMATCH` | BLOCK |
| Address poisoning (lookalike) | Proposed recipient shares the same prefix/suffix (e.g. first 4 + last 4 chars) as the locked recipient but differs in the middle. | `LOOKALIKE_ADDRESS_DETECTED` | BLOCK |
| Network | Proposed chain ID differs from the locked chain ID (including testnet vs mainnet). | `NETWORK_MISMATCH` | BLOCK |
| Input asset | Input token contract / CAIP-19 asset identity differs from the locked asset (even if ticker symbol matches, e.g. fake `USDC`). | `ASSET_MISMATCH` | BLOCK |
| Swap output asset | For swaps, proposed `outputAssetId` differs from locked `outputAssetId`, or `minAmountOut` is missing/below locked floor. | `OUTPUT_ASSET_MISMATCH` | BLOCK |
| Required data | A critical transaction field or token decimals metadata is missing, malformed, or cannot be verified. | `MISSING_CRITICAL_FIELD` | BLOCK |
| Slippage | Swap exceeds the user's explicitly configured maximum slippage. | `SLIPPAGE_EXCEEDED` | BLOCK |
| Replay / expiry | Locked intent has already been consumed (`HANDED_OFF`) or its TTL has expired. | `INTENT_REPLAY_OR_EXPIRED` | BLOCK |
| Payload mutation (TOCTOU) | Canonical `proposalHash` submitted at handoff does not match the inspected `proposalHash`. | `PAYLOAD_MUTATED_AFTER_CHECK` | BLOCK |

For an exact-intent firewall, use equality for amount by default, not merely `proposed <= requested`. Any permitted partial amount or range must be explicitly represented in the user's locked intent.

### Warning rules

| Check | Condition | Reason Code | Decision |
|---|---|---|---|
| Balance sanity (Tangem data) | Connected wallet balance is lower than proposed amount, or proposed amount exceeds a high-impact share (e.g. >50%) of wallet balance. | `INSUFFICIENT_BALANCE` / `HIGH_WALLET_IMPACT` | WARN (or BLOCK if user enables strict balance guard) |
| Recipient reputation | Recipient cannot be independently assessed, but exactly matches the user's explicitly supplied address. | `UNVERIFIED_RECIPIENT` | WARN or informational review |
| Fee | Fee exceeds the user's configured threshold, or fee data is unavailable. | `FEE_THRESHOLD_EXCEEDED` / `FEE_UNAVAILABLE` | WARN; BLOCK if the user made a fee cap a hard requirement |
| Unmapped MCP parameters | Raw MCP tool payload contains extra parameters not mapped by the Guardian adapter. | `UNMAPPED_MCP_PARAMS` | WARN; BLOCK if parameter is `data`/`calldata`/`delegate` |
| Non-critical data | A non-critical detail is unavailable. | `NON_CRITICAL_DATA_MISSING` | WARN |

### Verdict policy

- **BLOCK:** Any hard mismatch, missing critical parameter or failed required validation.
- **WARN:** No hard mismatch, but at least one configured non-critical warning exists.
- **PASS:** All required parameters are present, validated and match the locked intent, with no unresolved mandatory checks.

A PASS is not a guarantee that an asset, token contract, recipient or transaction is safe. It only means the checked parameters match the user's stated intent under the configured rules.

### Engineering requirements

- Use exact decimal arithmetic (e.g. decimal strings and a decimal library); do not use JavaScript floating-point `Number` for token amounts.
- Use standard chain and asset identifiers — **CAIP-2** for chains (e.g. `eip155:8453` for Base Mainnet vs `eip155:84532` for Base Sepolia) and **CAIP-19** for assets (e.g. `eip155:8453/erc20:0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913`) — never ticker symbol alone.
- Use chain-aware address validation and comparison (e.g. EIP-55 checksum for EVM, Base58 for Solana). Do not blindly lowercase addresses from every blockchain.
- Detect lookalike / address-poisoning attempts (same prefix/suffix, different middle characters) and highlight the differing middle segment in the UI rather than hiding it behind `0x71C...9A21` truncation.
- Validate token decimals and units (human units vs base units) before comparing amounts; BLOCK if decimals are unknown.
- Bind each locked intent to a **single-use lifecycle** (`DRAFT` -> `LOCKED` -> `INSPECTED` -> `HANDED_OFF` / `EXPIRED`) with a short TTL (e.g. 5 minutes) to prevent agent replay loops.
- Compute deterministic canonical hashes (`intentHash`, `proposalHash`) server-side; the Tangem handoff endpoint must accept only an unexpired, unused `inspectionId` whose verdict is `PASS` (or explicitly acknowledged `WARN`) and re-verify the hash before calling Tangem MCP (prevents TOCTOU mutation).
- Treat unavailable, malformed or ambiguous critical fields as BLOCK.
- Keep rules transparent and testable.

## 7. Security receipt and audit history

Every inspection creates a receipt containing:

- Unique inspection ID.
- Timestamp.
- Locked user intent.
- Proposed transaction fields.
- Per-field expected/actual comparison.
- Verdict and reason codes.
- Whether a Tangem request was submitted.
- MCP tool name and a safe correlation/reference ID, if available.

For the MVP, store non-sensitive receipts in browser local storage. Do not store OAuth tokens, private keys, seed phrases or unnecessary personal information in receipts. Consider redacting addresses in the history list while allowing detail view where appropriate.

Example:

```text
GUARDIAN RECEIPT: GDN-00821
Intent: Send 20 USDC to Alice on Base
Proposal: Send 200 USDC to an unverified address on Ethereum
Verdict: BLOCK
Findings:
- Amount mismatch
- Network mismatch
- Recipient not verified against the locked intent
Tangem request submitted: No
```

## 8. Application screens

Build three primary screens.

### Screen A — Dashboard

- Tangem connection status.
- Wallet name/identifier, if available and safe to display.
- Balance summary, if available.
- Recent inspection history.
- Counts of PASS, WARN and BLOCK inspections.
- Primary call to action: **Inspect transaction**.

### Screen B — Transaction Inspector

- Original user instruction.
- Extracted, confirmed and locked intent (with single-use status badge & TTL countdown).
- Agent-proposed transaction.
- Side-by-side parameter comparison (highlighting exact character diffs on lookalike addresses and contract mismatches on fake tickers).
- PASS/WARN/BLOCK verdict with structured reason codes.
- Plain-language explanation of each mismatch.
- **Tangem Tap-Verification Checklist** (on PASS): concise summary of the exact 4 values (`amount + asset`, `network`, `full/chunked recipient`, `max fee`) the user should verify on their phone before physically tapping their Tangem card/ring.
- Tangem handoff action only when permitted by policy and bound to the verified `proposalHash`.

### Screen C — Audit History

- Previous inspections.
- Verdict filters.
- Timestamp.
- Inspection detail and reason codes.
- Copyable security receipts.

## 9. Technical architecture

Recommended stack:

| Layer | Technology |
|---|---|
| Frontend | Next.js + React |
| Language | TypeScript |
| Styling | Tailwind CSS |
| Components | shadcn/ui |
| MCP integration | Official MCP TypeScript SDK (or the supported SDK/API for the chosen host) |
| Intent extraction | Structured-output LLM |
| Security logic | Custom deterministic TypeScript rules |
| MVP audit storage | Browser localStorage for non-sensitive receipts |
| Deployment | Vercel or self-hosted |

### Architecture flow

```text
User / AI agent
      |
      v
Guardian application
      |
      +--> Intent parser (LLM, structured output only)
      |
      +--> Locked intent (user-confirmed)
      |
      +--> Deterministic policy/risk engine
      |
      +--> Audit receipt
      |
      v
Tangem MCP adapter
      |
      v
Tangem MCP server
      |
      v
Tangem mobile app
      |
      v
User review and physical approval
```

### Important MCP implementation detail

Use the official Tangem MCP endpoint (Streamable HTTP):

`https://mcp.tangem.org/mcp`

**Verified OAuth discovery details (live endpoint probe):**
- Unauthenticated requests return `401` with `resource_metadata="https://mcp.tangem.org/.well-known/oauth-protected-resource/mcp"`.
- Authorization server: `https://authentication.tangem.org` (`/.well-known/oauth-authorization-server`).
- Supported auth features: OAuth 2.1 Authorization Code + PKCE (`S256`), `device_code` grant (`device_authorization_endpoint`), `refresh_token`, and **`client_id_metadata_document_supported: true` (CIMD)**.
- **Important 60-minute constraint:** Tangem does **not** expose a Dynamic Client Registration (`registration_endpoint`). Because CIMD requires `client_id` to be a publicly reachable HTTPS URL hosting a client metadata JSON document, a pure `localhost` Next.js app cannot complete CIMD OAuth without either:
  1. Deploying early (e.g. Vercel or HTTPS tunnel) so `/oauth/client-metadata.json` is publicly reachable over HTTPS, OR
  2. Using an MCP host (such as Antigravity / Claude / Cursor) that already manages the Tangem OAuth session, OR
  3. Falling back cleanly to an explicitly labelled **DEMO MODE** for the web UI while verifying real tool schemas via an authenticated MCP client.

First perform MCP tool discovery (`tools/list`) and inspect the actual JSON schemas and authorisation requirements. Do not invent tool names, parameter names or transport behaviour. Implement an adapter that maps actual MCP responses into Guardian's internal types.

Keep MCP credentials and OAuth tokens server-side. Do not put secrets in browser bundles or local storage. Implement the supported OAuth/authorisation flow for the user's Tangem wallet. If the chosen hosting/client architecture cannot securely support the MCP transport or OAuth flow in the available time, keep live wallet connection out of scope and clearly label the app as DEMO MODE.

## 10. Suggested project structure

```text
mcp-guardian/
├── app/
│   ├── page.tsx
│   ├── inspect/page.tsx
│   ├── history/page.tsx
│   └── api/
│       ├── wallet/
│       ├── inspect/
│       └── transaction/
├── components/
│   ├── WalletStatus.tsx
│   ├── IntentForm.tsx
│   ├── TransactionDiff.tsx
│   ├── RiskVerdict.tsx
│   └── SecurityReceipt.tsx
├── lib/
│   ├── tangem/
│   │   ├── client.ts
│   │   ├── discovery.ts
│   │   └── adapter.ts
│   ├── guardian/
│   │   ├── parser.ts
│   │   ├── engine.ts
│   │   └── rules.ts
│   └── audit.ts
└── types/
    ├── intent.ts
    └── transaction.ts
```

## 11. Internal data contracts

These are Guardian's internal types. The Tangem adapter must map actual MCP results into them; do not assume Tangem uses these exact fields.

```ts
export type TrustedContact = {
  id: string;
  alias: string; // e.g. "Alice"
  chainNamespace: "eip155" | "solana" | "bip122";
  address: string;
  verifiedAt: string;
};

export type IntentStatus = "DRAFT" | "LOCKED" | "CONSUMED" | "EXPIRED";

export type Intent = {
  id: string;
  status: IntentStatus;
  intentHash: string; // canonical SHA-256 of locked fields
  expiresAt: string;  // ISO timestamp (single-use TTL)
  action: "transfer" | "swap";
  chainId: string;        // CAIP-2, e.g. "eip155:8453"
  network: string;        // human label, e.g. "Base Mainnet"
  inputAssetId: string;   // CAIP-19, e.g. "eip155:8453/erc20:0x833589..."
  inputDecimals: number;
  amount: string;         // exact decimal string in human units
  recipient?: string;
  outputAssetId?: string; // CAIP-19 for swaps
  minAmountOut?: string;  // exact decimal string floor for swaps
  maxSlippageBps?: number;
  maxFee?: {
    amount: string;
    assetId: string;
  };
};

export type ProposedTransaction = {
  action: "transfer" | "swap" | "approve" | "permit" | "unknown";
  chainId?: string;
  network?: string;
  inputAssetId?: string;
  inputDecimals?: number;
  amount?: string;
  recipient?: string;
  outputAssetId?: string;
  minAmountOut?: string;
  slippageBps?: number;
  fee?: {
    amount: string;
    assetId: string;
  };
  hasArbitraryCalldata?: boolean;
  unmappedParams?: string[];
  rawMcpTool: string;
  proposalHash: string; // canonical SHA-256 of raw proposal payload
};

export type Verdict = "PASS" | "WARN" | "BLOCK";

export type ReasonCode =
  | "ACTION_MISMATCH"
  | "UNEXPECTED_PRIVILEGED_ACTION"
  | "AMOUNT_MISMATCH"
  | "RECIPIENT_MISMATCH"
  | "LOOKALIKE_ADDRESS_DETECTED"
  | "NETWORK_MISMATCH"
  | "ASSET_MISMATCH"
  | "OUTPUT_ASSET_MISMATCH"
  | "MISSING_CRITICAL_FIELD"
  | "SLIPPAGE_EXCEEDED"
  | "INTENT_REPLAY_OR_EXPIRED"
  | "PAYLOAD_MUTATED_AFTER_CHECK"
  | "INSUFFICIENT_BALANCE"
  | "HIGH_WALLET_IMPACT"
  | "UNVERIFIED_RECIPIENT"
  | "FEE_THRESHOLD_EXCEEDED"
  | "FEE_UNAVAILABLE"
  | "UNMAPPED_MCP_PARAMS"
  | "NON_CRITICAL_DATA_MISSING";

export type InspectionResult = {
  id: string;
  intentId: string;
  intentHash: string;
  proposalHash: string;
  verdict: Verdict;
  reasonCodes: ReasonCode[];
  reasons: string[];
  checks: {
    field: string;
    expected?: string;
    actual?: string;
    status: "MATCH" | "MISMATCH" | "UNKNOWN";
    detail?: string;
  }[];
  handoffPermitted: boolean;
  createdAt: string;
};
```

## 12. Demo scenarios

### Scenario A — Safe transaction

- User locks intent: transfer exactly 20 USDC to Alice's known address on Base.
- Proposal has matching chain ID, token identity, amount and recipient.
- All required fields are present and valid.
- Guardian returns PASS.
- The UI offers the supported Tangem handoff, if the relevant tool and schema are available.
- User reviews and physically approves in Tangem.

### Scenario B — Suspicious/mismatched transaction

- User locks intent: transfer exactly 20 USDC to Alice's address on Base.
- Proposal says 200 USDC to a different address on Ethereum.
- Guardian returns BLOCK.
- UI highlights amount, recipient and network mismatches.
- No Tangem write/request tool is invoked.
- Guardian generates a BLOCK receipt.

### Scenario C — Stealth attack (Address Poisoning & Fake Token Contract)

- User locks intent: transfer exactly 20 native USDC (`eip155:8453/erc20:0x833589...`) to Alice (`0x71C4...9A21`) on Base.
- Agent proposes a transaction that looks identical at a glance: `20 USDC` on `Base` to `0x71C4...9A21`.
- Under the hood: the middle characters of the recipient address are altered (vanity address poisoning) **or** the token contract is a spoofed `USDC` contract on Base.
- Guardian returns BLOCK with `LOOKALIKE_ADDRESS_DETECTED` / `ASSET_MISMATCH` and visually highlights the differing middle characters and contract address mismatch.
- Demonstrates why deterministic inspection beats human glance-checking on mobile before tapping Tangem.

Clearly label simulated proposals and sample wallet data as demo data. Never present fabricated data as live Tangem output.

## 13. One-hour implementation plan

| Time | Task | Deliverable |
|---|---|---|
| 00–08 min | Project setup | Next.js app, Tailwind, UI shell and dashboard. |
| 08–18 min | Tangem MCP discovery | Connect if feasible; inspect tools/schemas; test read-only calls; add explicit demo fallback. |
| 18–28 min | Intent parser | Capture instruction, parse to typed structure, allow user confirmation and locking. |
| 28–40 min | Risk engine | Implement deterministic rules and unit tests for mismatches. |
| 40–50 min | Inspection UI | Field comparison, verdict, explanations and receipt. |
| 50–60 min | Demo and polish | Test matching and mismatching examples; implement handoff only if verified and safe. |

### Cut scope in this order if time runs short

1. Working inspection engine.
2. Clear transaction comparison UI.
3. Real Tangem read-only connection.
4. Audit history.
5. Actual transaction-request handoff.

A functioning inspection engine with a clearly labelled read-only/demo connection is better than a broken app that claims to execute transactions.

## 14. Security boundaries

- Never request or store recovery phrases.
- Never request private keys.
- Never attempt automatic signing or approval.
- Never let an LLM override BLOCK.
- Never treat PASS as proof that a token, contract or recipient is inherently safe.
- Never forward a transaction with missing critical parameters.
- Never call write-capable MCP tools before policy approval.
- Keep credentials server-side and out of audit records.
- Show whether a transaction request was actually submitted; do not claim submission or confirmation without evidence from the real response.
- Keep the user's original intent immutable after confirmation. To change it, require a new explicit confirmation and a new inspection.

### Product limitation to communicate

A Guardian UI that checks proposals generated inside its own application is a **preflight security layer**, not automatically a universal MCP firewall. A separate AI client with a direct Tangem connection could bypass the app.

For a fuller product, build a Guardian MCP proxy:

```text
AI Agent
   |
   v
Guardian MCP Proxy
   |
   v
Policy Engine
   |
   v
Tangem MCP
```

The proxy exposes guarded equivalents of Tangem tools and intercepts write requests before forwarding them. It must also ensure the agent cannot bypass Guardian by retaining a separate direct connection to Tangem.

## 15. Definition of done

- [ ] Dashboard loads and is responsive.
- [ ] Tangem MCP connection works, or demo mode is clearly labelled.
- [ ] Real wallet data is shown only when actually retrieved.
- [ ] User intent can be captured, reviewed and locked.
- [ ] Matching transaction produces PASS.
- [ ] Changed amount produces BLOCK.
- [ ] Changed recipient produces BLOCK.
- [ ] Changed network produces BLOCK.
- [ ] Changed asset/action (or unexpected `approve`/`permit`) produces BLOCK.
- [ ] Lookalike poisoned address produces BLOCK and highlights the differing middle characters.
- [ ] Replaying an already-consumed intent or mutating payload after PASS produces BLOCK.
- [ ] Missing critical fields produce BLOCK.
- [ ] Audit receipt is generated with canonical hashes and reason codes.
- [ ] No write/request tool is invoked after BLOCK.
- [ ] A PASS is not represented as a signed transaction, and shows a Tangem Tap-Verification Checklist.
- [ ] Tangem's final approval remains user-controlled.

## 16. Copy-paste implementation prompt

Act as a senior full-stack engineer specialising in AI agents, MCP integrations, crypto security and premium fintech interfaces.

Build a working MVP called **MCP Guardian** using Next.js, React, TypeScript, Tailwind CSS and shadcn/ui.

MCP Guardian is an intent firewall for Tangem AI wallet interactions. It compares the user's original transaction instruction with an AI agent's proposed transaction before allowing a transaction request to reach Tangem MCP.

Use the official Tangem MCP endpoint `https://mcp.tangem.org/mcp` (note: uses OAuth 2.1 with PKCE S256 and `client_id_metadata_document_supported: true` / CIMD at `https://authentication.tangem.org`, with no DCR endpoint). First discover the available tools and inspect their real JSON schemas and OAuth requirements. Do not invent tool names or parameters. Keep credentials server-side. If live authorisation or MCP transport cannot be implemented securely in the available time, provide an explicitly labelled DEMO MODE with sample data.

Implement:
1. Tangem connection status and read-only wallet data where available (used for balance sanity checks).
2. Minimal Trusted Contacts registry (e.g. Alice -> verified address) so models never invent addresses.
3. Natural-language intent capture, structured extraction, and immutable single-use locking with TTL and canonical `intentHash`.
4. Proposed transaction input with canonical `proposalHash`.
5. Deterministic PASS/WARN/BLOCK policy engine with structured `ReasonCode`s (including lookalike address poisoning detection, fake token contract detection via CAIP-2/CAIP-19, unexpected `approve`/`permit` blocking, swap output/recipient validation, and replay/TOCTOU protection).
6. Side-by-side field comparison (highlighting differing middle characters on lookalike addresses) and clear explanations.
7. Local, non-sensitive audit receipts with canonical hashes.
8. A "Verify Before You Tap" Tangem checklist and handoff only after policy approval, bound to the verified `proposalHash`, using a discovered MCP tool/schema.

The LLM may parse and explain but must never decide or override the security verdict. Use exact decimal arithmetic, chain-aware address validation, CAIP-2 chain ID and CAIP-19 token contract identity. Missing critical parameters must BLOCK. Never sign automatically or bypass Tangem's physical approval process.

Build three screens: Dashboard, Transaction Inspector and Audit History. Use a premium dark cybersecurity/fintech visual style: near-black background, subtle grey cards, emerald PASS, amber WARN and red BLOCK. Make the transaction comparison the visual centrepiece.

Include three clearly labelled demo scenarios: (A) an exact matching 20 USDC transfer to Alice on Base (PASS), (B) a manipulated proposal for 200 USDC on Ethereum to a different address (BLOCK), and (C) a stealth attack with a lookalike poisoned address (`0x71C4...9A21` with altered middle chars) or spoofed `USDC` contract on Base (BLOCK). Never portray simulated data as live wallet data.

Prioritise a small complete and reliable working flow over broad features. Add validation, loading/error states and tests for the risk rules. Do not claim a transaction was submitted, signed or confirmed unless the actual MCP response supports that claim.
