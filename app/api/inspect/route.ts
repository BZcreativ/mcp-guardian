import { NextResponse } from "next/server";
import type { Intent, ProposedTransaction } from "@/types/guardian";
import {
  computeProposalHash,
  evaluateTransaction,
} from "@/lib/guardian/engine";
import {
  DEMO_USER_WALLET_ADDRESS,
  DEMO_WALLET_SNAPSHOT,
} from "@/lib/tangem/adapter";
import { getInspectionStore } from "@/lib/server-store";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      intent?: Intent;
      proposal?: Omit<ProposedTransaction, "proposalHash"> & {
        proposalHash?: string;
      };
    };

    if (!body.intent || !body.proposal) {
      return NextResponse.json(
        { error: "Both locked intent and proposed transaction are required." },
        { status: 400 }
      );
    }

    const proposalWithHash: ProposedTransaction = {
      ...body.proposal,
      proposalHash: computeProposalHash(body.proposal),
    };

    const inspection = evaluateTransaction(body.intent, proposalWithHash, {
      userWalletAddress: DEMO_USER_WALLET_ADDRESS,
      walletBalances: DEMO_WALLET_SNAPSHOT.balances,
    });

    // Store server-side binding for TOCTOU & replay protection at handoff time
    getInspectionStore().set(inspection.id, {
      inspection,
      intent: body.intent,
      proposal: proposalWithHash,
      consumed: false,
    });

    return NextResponse.json({
      inspection,
      proposal: proposalWithHash,
    });
  } catch {
    return NextResponse.json(
      { error: "Invalid inspection request payload." },
      { status: 400 }
    );
  }
}
