import { NextResponse } from "next/server";
import { Connection, PublicKey } from "@solana/web3.js";
import {
  PumpAgent,
  getTokenAgentPaymentsPDA,
  decodeTokenAgentPayments,
} from "@pump-fun/agent-payments-sdk";

export async function GET() {
  try {
    const connection = new Connection(process.env.SOLANA_RPC_URL!);
    const agentMint = new PublicKey(process.env.AGENT_TOKEN_MINT_ADDRESS!);
    const currencyMint = new PublicKey(process.env.CURRENCY_MINT!);

    const agent = new PumpAgent(agentMint, "mainnet", connection);
    const balances = await agent.getBalances(currencyMint);

    // Fetch on-chain agent data to get authority and buybackBps
    const [agentPDA] = getTokenAgentPaymentsPDA(agentMint);
    const accountInfo = await connection.getAccountInfo(agentPDA);

    let authority: string | null = null;
    let buybackBps: number | null = null;

    if (accountInfo) {
      try {
        const agentData = decodeTokenAgentPayments(accountInfo.data);
        authority = agentData.agentAuthority?.toBase58() ?? null;
        buybackBps = agentData.buybackBps ?? null;
      } catch {
        // Log the raw decoded data to understand the structure
        console.log("Agent PDA data length:", accountInfo.data.length);
      }
    }

    return NextResponse.json({
      authority,
      buybackBps,
      paymentVault: {
        address: balances.paymentVault.address.toBase58(),
        balance: balances.paymentVault.balance.toString(),
      },
      buybackVault: {
        address: balances.buybackVault.address.toBase58(),
        balance: balances.buybackVault.balance.toString(),
      },
      withdrawVault: {
        address: balances.withdrawVault.address.toBase58(),
        balance: balances.withdrawVault.balance.toString(),
      },
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    console.error("Agent status error:", message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
