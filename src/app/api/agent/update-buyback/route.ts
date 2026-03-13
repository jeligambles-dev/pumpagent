import { NextRequest, NextResponse } from "next/server";
import { Connection, PublicKey, Transaction } from "@solana/web3.js";
import { PumpAgent } from "@pump-fun/agent-payments-sdk";

export async function POST(req: NextRequest) {
  try {
    const { authority, buybackBps } = await req.json();

    if (!authority || buybackBps === undefined) {
      return NextResponse.json(
        { error: "Missing authority or buybackBps" },
        { status: 400 },
      );
    }

    const connection = new Connection(process.env.SOLANA_RPC_URL!);
    const agentMint = new PublicKey(process.env.AGENT_TOKEN_MINT_ADDRESS!);
    const authorityKey = new PublicKey(authority);

    const agent = new PumpAgent(agentMint, "mainnet", connection);

    const instruction = await agent.updateBuybackBps({
      authority: authorityKey,
      buybackBps: Number(buybackBps),
    });

    const { blockhash } = await connection.getLatestBlockhash("confirmed");
    const tx = new Transaction();
    tx.recentBlockhash = blockhash;
    tx.feePayer = authorityKey;
    tx.add(instruction);

    const serializedTx = tx
      .serialize({ requireAllSignatures: false })
      .toString("base64");

    return NextResponse.json({ transaction: serializedTx });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    console.error("Update buyback error:", message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
