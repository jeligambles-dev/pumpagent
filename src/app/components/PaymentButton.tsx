"use client";

import { useState } from "react";
import { useWallet, useConnection } from "@solana/wallet-adapter-react";
import { WalletMultiButton } from "@solana/wallet-adapter-react-ui";
import { Transaction } from "@solana/web3.js";

async function signAndSendPayment(
  txBase64: string,
  signTransaction: (tx: Transaction) => Promise<Transaction>,
  connection: import("@solana/web3.js").Connection,
): Promise<string> {
  const tx = Transaction.from(Buffer.from(txBase64, "base64"));
  const signedTx = await signTransaction(tx);

  const signature = await connection.sendRawTransaction(signedTx.serialize(), {
    skipPreflight: false,
    preflightCommitment: "confirmed",
  });

  const latestBlockhash = await connection.getLatestBlockhash("confirmed");
  await connection.confirmTransaction(
    { signature, ...latestBlockhash },
    "confirmed",
  );

  return signature;
}

export default function PaymentButton() {
  const { publicKey, signTransaction, connected } = useWallet();
  const { connection } = useConnection();
  const [status, setStatus] = useState<string>("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<string>("");

  const handlePayment = async () => {
    if (!publicKey || !signTransaction) return;

    setLoading(true);
    setStatus("Building transaction...");
    setResult("");

    try {
      // Step 1: Request transaction from server
      const buildRes = await fetch("/api/payment/build", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userWallet: publicKey.toBase58() }),
      });

      if (!buildRes.ok) {
        throw new Error("Failed to build transaction");
      }

      const { transaction, memo, startTime, endTime, amount } =
        await buildRes.json();

      // Step 2: Sign and send
      setStatus("Waiting for wallet approval...");
      const signature = await signAndSendPayment(
        transaction,
        signTransaction,
        connection,
      );

      setStatus("Verifying payment on-chain...");

      // Step 3: Verify payment server-side
      const verifyRes = await fetch("/api/payment/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userWallet: publicKey.toBase58(),
          memo: Number(memo),
          startTime: Number(startTime),
          endTime: Number(endTime),
          amount: Number(amount),
          signature,
        }),
      });

      const verifyData = await verifyRes.json();

      if (verifyData.verified) {
        // Distribute payments to buyback + withdraw vaults
        if (verifyData.distributeTx) {
          try {
            setStatus("Distributing payments to vaults...");
            await signAndSendPayment(
              verifyData.distributeTx,
              signTransaction,
              connection,
            );
          } catch (distErr) {
            console.error("Distribute failed:", distErr);
            // Non-fatal — payment still went through
          }
        }

        setStatus("Payment confirmed!");
        setResult(verifyData.message || "Service delivered successfully.");
      } else {
        setStatus("Payment could not be verified. Please try again.");
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Unknown error";
      setStatus(`Error: ${message}`);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex flex-col items-center gap-6">
      <WalletMultiButton />

      {connected && (
        <>
          <p className="text-sm text-zinc-400">
            Connected: {publicKey?.toBase58().slice(0, 8)}...
          </p>

          <button
            onClick={handlePayment}
            disabled={loading}
            className="rounded-full bg-purple-600 px-8 py-3 text-white font-medium transition-colors hover:bg-purple-700 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {loading ? "Processing..." : "Pay 0.01 SOL"}
          </button>
        </>
      )}

      {status && (
        <p className="text-sm text-zinc-300 text-center max-w-md">{status}</p>
      )}

      {result && (
        <div className="mt-4 rounded-lg border border-green-500/30 bg-green-500/10 p-4 text-green-400 text-sm max-w-md text-center">
          {result}
        </div>
      )}
    </div>
  );
}
