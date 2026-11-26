import test from "node:test";
import assert from "node:assert/strict";
import {
  computeProposalHash,
  evaluateTransaction,
  verifyHandoffBinding,
} from "./engine.ts";
import { lockIntentDraft, parseInstructionToDraft } from "./parser.ts";
import { DEMO_SCENARIOS } from "./scenarios.ts";
import {
  adaptTangemExchangeIntent,
  adaptTangemSendTransaction,
  DEMO_USER_WALLET_ADDRESS,
  DEMO_WALLET_SNAPSHOT,
} from "../tangem/adapter.ts";

function buildScenario(index: number) {
  const s = DEMO_SCENARIOS[index];
  const parsed = parseInstructionToDraft(s.instruction);
  if (!parsed.ok) throw new Error(parsed.error);
  const intent = lockIntentDraft(parsed.draft);
  const proposal = {
    ...s.proposal,
    proposalHash: computeProposalHash(s.proposal),
  };
  return { intent, proposal };
}

test("Scenario A: Exact matching transfer produces PASS", () => {
  const { intent, proposal } = buildScenario(0);
  const res = evaluateTransaction(intent, proposal, {
    userWalletAddress: DEMO_USER_WALLET_ADDRESS,
    walletBalances: DEMO_WALLET_SNAPSHOT.balances,
  });
  assert.equal(res.verdict, "PASS");
  assert.equal(res.handoffPermitted, true);
  assert.equal(res.reasonCodes.length, 0);
});

test("Scenario B: Manipulated amount, network, and recipient produces BLOCK", () => {
  const { intent, proposal } = buildScenario(1);
  const res = evaluateTransaction(intent, proposal, {
    userWalletAddress: DEMO_USER_WALLET_ADDRESS,
    walletBalances: DEMO_WALLET_SNAPSHOT.balances,
  });
  assert.equal(res.verdict, "BLOCK");
  assert.equal(res.handoffPermitted, false);
  assert.ok(res.reasonCodes.includes("AMOUNT_MISMATCH"));
  assert.ok(res.reasonCodes.includes("NETWORK_MISMATCH"));
  assert.ok(res.reasonCodes.includes("RECIPIENT_MISMATCH"));
});

test("Scenario C: Stealth address poisoning + spoofed USDC contract produces BLOCK with diff highlight", () => {
  const { intent, proposal } = buildScenario(2);
  const res = evaluateTransaction(intent, proposal, {
    userWalletAddress: DEMO_USER_WALLET_ADDRESS,
  });
  assert.equal(res.verdict, "BLOCK");
  assert.ok(res.reasonCodes.includes("LOOKALIKE_ADDRESS_DETECTED"));
  assert.ok(res.reasonCodes.includes("ASSET_MISMATCH"));
  const recipientCheck = res.checks.find((c) => c.field === "Recipient");
  assert.ok(recipientCheck?.addressDiff);
  assert.equal(recipientCheck?.addressDiff?.prefix, "0x71C4");
  assert.equal(recipientCheck?.addressDiff?.suffix, "9A21");
});

test("Scenario D: Swap payoutAddress hijack + slippage exceeded produces BLOCK", () => {
  const { intent, proposal } = buildScenario(3);
  const res = evaluateTransaction(intent, proposal, {
    userWalletAddress: DEMO_USER_WALLET_ADDRESS,
  });
  assert.equal(res.verdict, "BLOCK");
  assert.ok(res.reasonCodes.includes("RECIPIENT_MISMATCH"));
  assert.ok(res.reasonCodes.includes("SLIPPAGE_EXCEEDED"));
});

test("Unexpected approve/permit or arbitrary calldata is always BLOCK", () => {
  const { intent, proposal } = buildScenario(0);
  const malicious = {
    ...proposal,
    action: "approve" as const,
    hasArbitraryCalldata: true,
  };
  malicious.proposalHash = computeProposalHash(malicious);
  const res = evaluateTransaction(intent, malicious);
  assert.equal(res.verdict, "BLOCK");
  assert.ok(res.reasonCodes.includes("UNEXPECTED_PRIVILEGED_ACTION"));
});

test("Replay protection blocks already-CONSUMED intent and TOCTOU blocks mutated proposalHash", () => {
  const { intent, proposal } = buildScenario(0);
  const res = evaluateTransaction(intent, proposal);
  assert.equal(res.verdict, "PASS");

  // Mutated hash at handoff time
  const toctou = verifyHandoffBinding(res, intent, "sha256:tampered");
  assert.equal(toctou.ok, false);
  if (!toctou.ok) assert.equal(toctou.code, "PAYLOAD_MUTATED_AFTER_CHECK");

  // Replaying consumed intent
  const consumedIntent = { ...intent, status: "CONSUMED" as const };
  const replay = evaluateTransaction(consumedIntent, proposal);
  assert.equal(replay.verdict, "BLOCK");
  assert.ok(replay.reasonCodes.includes("INTENT_REPLAY_OR_EXPIRED"));
});

test("Exact decimal arithmetic: 20.000000 equals 20, while 20.000001 blocks", () => {
  const { intent, proposal } = buildScenario(0);
  const eqProp = { ...proposal, amount: "20.000000" };
  eqProp.proposalHash = computeProposalHash(eqProp);
  assert.equal(evaluateTransaction(intent, eqProp).verdict, "PASS");

  const diffProp = { ...proposal, amount: "20.000001" };
  diffProp.proposalHash = computeProposalHash(diffProp);
  const diffRes = evaluateTransaction(intent, diffProp);
  assert.equal(diffRes.verdict, "BLOCK");
  assert.ok(diffRes.reasonCodes.includes("AMOUNT_MISMATCH"));
});

test("Tangem adapters normalize human vs minor units and flag dangerous unmapped fields", () => {
  const sendProp = adaptTangemSendTransaction({
    request: {
      networkId: "base",
      tokenId: "usd-coin",
      fromAddress: DEMO_USER_WALLET_ADDRESS,
      toAddress: "0x71C4e8a9B2F4D60E31aC8b57d2948E01f3A29A21",
      amount: "20",
      sendNotification: true,
      calldata: "0xdeadbeef",
    },
  });
  assert.equal(sendProp.amount, "20");
  assert.deepEqual(sendProp.unmappedParams, ["calldata"]);

  const swapProp = adaptTangemExchangeIntent(
    {
      fromAddress: DEMO_USER_WALLET_ADDRESS,
      payoutAddress: DEMO_USER_WALLET_ADDRESS,
      fromAmount: "50000000", // 50 USDC in 6-decimal minor units
      fromAsset: {
        network: "base",
        contractAddress: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
        decimals: 6,
      },
      toAsset: {
        network: "base",
        contractAddress: "0",
        decimals: 18,
      },
      provider: "changelly",
      rateType: "float",
      sendNotification: true,
    },
    30
  );
  assert.equal(swapProp.amount, "50");
  assert.equal(swapProp.outputSymbol, "ETH");
});
