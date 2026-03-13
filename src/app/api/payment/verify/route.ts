import { NextRequest, NextResponse } from "next/server";
import { Connection, PublicKey, Transaction } from "@solana/web3.js";
import { PumpAgent } from "@pump-fun/agent-payments-sdk";

export async function POST(req: NextRequest) {
  try {
    const { userWallet, memo, startTime, endTime, amount } = await req.json();

    if (!userWallet || !memo || !startTime || !endTime || !amount) {
      return NextResponse.json(
        { error: "Missing required fields" },
        { status: 400 },
      );
    }

    const connection = new Connection(process.env.SOLANA_RPC_URL!);
    const agentMint = new PublicKey(process.env.AGENT_TOKEN_MINT_ADDRESS!);
    const currencyMint = new PublicKey(process.env.CURRENCY_MINT!);
    const userPublicKey = new PublicKey(userWallet);
    const agent = new PumpAgent(agentMint, "mainnet", connection);

    // Retry loop — transactions may take a few seconds to confirm
    for (let attempt = 0; attempt < 10; attempt++) {
      const verified = await agent.validateInvoicePayment({
        user: userPublicKey,
        currencyMint,
        amount: Number(amount),
        memo: Number(memo),
        startTime: Number(startTime),
        endTime: Number(endTime),
      });

      if (verified) {
        // Build distribute transaction for the user to sign
        let distributeTx: string | null = null;
        try {
          const distributeIxs = await agent.distributePayments({
            user: userPublicKey,
            currencyMint,
            includeTransferExtraLamportsForNative: true,
          });

          const { blockhash } = await connection.getLatestBlockhash("confirmed");
          const tx = new Transaction();
          tx.recentBlockhash = blockhash;
          tx.feePayer = userPublicKey;
          tx.add(...distributeIxs);

          distributeTx = tx
            .serialize({ requireAllSignatures: false })
            .toString("base64");
        } catch (distErr) {
          console.error("Failed to build distribute tx:", distErr);
        }

        return NextResponse.json({
          verified: true,
          message: "Payment confirmed! Your service has been delivered.",
          distributeTx,
        });
      }

      await new Promise((r) => setTimeout(r, 2000));
    }

    return NextResponse.json({ verified: false });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    console.error("Verify payment error:", message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
