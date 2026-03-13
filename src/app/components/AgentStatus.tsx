"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { useWallet, useConnection } from "@solana/wallet-adapter-react";
import { Transaction } from "@solana/web3.js";

interface VaultInfo {
  address: string;
  balance: string;
}

interface AgentBalances {
  authority: string | null;
  buybackBps: number | null;
  paymentVault: VaultInfo;
  buybackVault: VaultInfo;
  withdrawVault: VaultInfo;
}

function lamportsToSol(lamports: string): string {
  const val = Number(lamports) / 1e9;
  return val.toFixed(6);
}

export default function AgentStatus() {
  const { publicKey, signTransaction, connected } = useWallet();
  const { connection } = useConnection();
  const [balances, setBalances] = useState<AgentBalances | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [distributing, setDistributing] = useState(false);
  const [distributeStatus, setDistributeStatus] = useState("");
  const [updatingBuyback, setUpdatingBuyback] = useState(false);
  const [autoRefresh, setAutoRefresh] = useState(false);
  const [log, setLog] = useState<string[]>([]);
  const prevBuybackBalance = useRef<string | null>(null);

  const addLog = useCallback((msg: string) => {
    const time = new Date().toLocaleTimeString();
    setLog((prev) => [`[${time}] ${msg}`, ...prev].slice(0, 50));
  }, []);

  const fetchStatus = async (silent = false) => {
    try {
      if (!silent) setLoading(true);
      const res = await fetch("/api/agent/status");
      if (!res.ok) throw new Error("Failed to fetch agent status");
      const data = await res.json();

      // Detect buyback vault changes
      const newBuybackBal = data.buybackVault.balance;
      if (prevBuybackBalance.current !== null && prevBuybackBalance.current !== newBuybackBal) {
        const oldSol = (Number(prevBuybackBalance.current) / 1e9).toFixed(6);
        const newSol = (Number(newBuybackBal) / 1e9).toFixed(6);
        if (Number(newBuybackBal) < Number(prevBuybackBalance.current)) {
          addLog(`BUYBACK EXECUTED! Vault: ${oldSol} -> ${newSol} SOL`);
        } else {
          addLog(`Buyback vault changed: ${oldSol} -> ${newSol} SOL`);
        }
      }
      prevBuybackBalance.current = newBuybackBal;

      setBalances(data);
      setError("");
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Unknown error");
    } finally {
      if (!silent) setLoading(false);
    }
  };

  const handleDistribute = async () => {
    if (!publicKey || !signTransaction) return;

    setDistributing(true);
    setDistributeStatus("Building transaction...");

    try {
      const res = await fetch("/api/agent/distribute", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userWallet: publicKey.toBase58() }),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Failed to build distribute transaction");
      }

      const { transaction } = await res.json();

      setDistributeStatus("Waiting for wallet approval...");
      const tx = Transaction.from(Buffer.from(transaction, "base64"));
      const signedTx = await signTransaction(tx);

      const signature = await connection.sendRawTransaction(
        signedTx.serialize(),
        { skipPreflight: false, preflightCommitment: "confirmed" },
      );

      const latestBlockhash = await connection.getLatestBlockhash("confirmed");
      await connection.confirmTransaction(
        { signature, ...latestBlockhash },
        "confirmed",
      );

      setDistributeStatus("Distribution complete!");
      await fetchStatus();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Unknown error";
      setDistributeStatus(`Error: ${message}`);
    } finally {
      setDistributing(false);
    }
  };

  const handleSetBuyback100 = async () => {
    if (!publicKey || !signTransaction) return;

    setUpdatingBuyback(true);
    setDistributeStatus("Setting buyback to 100%...");

    try {
      const res = await fetch("/api/agent/update-buyback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          authority: publicKey.toBase58(),
          buybackBps: 10000,
        }),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Failed to build transaction");
      }

      const { transaction } = await res.json();

      setDistributeStatus("Waiting for wallet approval...");
      const tx = Transaction.from(Buffer.from(transaction, "base64"));
      const signedTx = await signTransaction(tx);

      const signature = await connection.sendRawTransaction(
        signedTx.serialize(),
        { skipPreflight: false, preflightCommitment: "confirmed" },
      );

      const latestBlockhash = await connection.getLatestBlockhash("confirmed");
      await connection.confirmTransaction(
        { signature, ...latestBlockhash },
        "confirmed",
      );

      setDistributeStatus("Buyback set to 100%!");
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Unknown error";
      setDistributeStatus(`Error: ${message}`);
    } finally {
      setUpdatingBuyback(false);
    }
  };

  useEffect(() => {
    fetchStatus();
  }, []);

  useEffect(() => {
    if (!autoRefresh) return;
    const interval = setInterval(() => fetchStatus(true), 30000);
    addLog("Auto-refresh started (every 30s)");
    return () => clearInterval(interval);
  }, [autoRefresh, addLog]);

  const hasPaymentBalance =
    balances && Number(balances.paymentVault.balance) > 0;

  return (
    <div className="w-full max-w-lg rounded-xl border border-zinc-800 bg-zinc-900/50 p-6">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-lg font-semibold text-white">Agent Vaults</h2>
        <button
          onClick={fetchStatus}
          disabled={loading}
          className="text-xs text-zinc-400 hover:text-white transition-colors disabled:opacity-50"
        >
          {loading ? "Loading..." : "Refresh"}
        </button>
      </div>

      {error && <p className="text-sm text-red-400">{error}</p>}

      {balances && balances.authority && (
        <div className="mb-4 rounded-lg border border-zinc-700/50 bg-zinc-800/50 p-3">
          <p className="text-xs text-zinc-500">
            Authority:{" "}
            <span className="font-mono text-zinc-300">
              {balances.authority}
            </span>
          </p>
          <p className="text-xs text-zinc-500 mt-1">
            Buyback:{" "}
            <span className="font-mono text-zinc-300">
              {balances.buybackBps !== null
                ? `${(balances.buybackBps / 100).toFixed(1)}%`
                : "N/A"}
            </span>
          </p>
        </div>
      )}

      {balances && (
        <div className="flex flex-col gap-4">
          <VaultCard
            label="Payment Vault"
            description="Incoming payments land here"
            balance={lamportsToSol(balances.paymentVault.balance)}
            address={balances.paymentVault.address}
          />
          <VaultCard
            label="Buyback Vault"
            description="Funds allocated for token buyback"
            balance={lamportsToSol(balances.buybackVault.balance)}
            address={balances.buybackVault.address}
          />
          <VaultCard
            label="Withdraw Vault"
            description="Funds available to withdraw"
            balance={lamportsToSol(balances.withdrawVault.balance)}
            address={balances.withdrawVault.address}
          />
        </div>
      )}

      {connected && hasPaymentBalance && (
        <button
          onClick={handleDistribute}
          disabled={distributing}
          className="mt-4 w-full rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {distributing ? "Processing..." : "Distribute to Vaults"}
        </button>
      )}

      {connected && (
        <button
          onClick={handleSetBuyback100}
          disabled={updatingBuyback}
          className="mt-4 w-full rounded-lg bg-purple-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-purple-700 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {updatingBuyback ? "Processing..." : "Set 100% Buyback"}
        </button>
      )}

      {distributeStatus && (
        <p className="mt-3 text-sm text-zinc-400 text-center">
          {distributeStatus}
        </p>
      )}

      <div className="mt-4 flex items-center justify-between">
        <button
          onClick={() => setAutoRefresh((v) => !v)}
          className={`text-xs px-3 py-1.5 rounded-md transition-colors ${
            autoRefresh
              ? "bg-green-600/20 text-green-400 border border-green-500/30"
              : "bg-zinc-800 text-zinc-400 border border-zinc-700"
          }`}
        >
          {autoRefresh ? "Monitoring ON" : "Start Monitoring"}
        </button>
        {autoRefresh && (
          <span className="text-xs text-green-400 animate-pulse">
            Polling every 30s
          </span>
        )}
      </div>

      {log.length > 0 && (
        <div className="mt-4 rounded-lg border border-zinc-700/50 bg-zinc-800/50 p-3 max-h-40 overflow-y-auto">
          <p className="text-xs font-medium text-zinc-400 mb-2">Activity Log</p>
          {log.map((entry, i) => (
            <p
              key={i}
              className={`text-xs font-mono ${
                entry.includes("BUYBACK EXECUTED")
                  ? "text-green-400 font-bold"
                  : "text-zinc-500"
              }`}
            >
              {entry}
            </p>
          ))}
        </div>
      )}
    </div>
  );
}

function VaultCard({
  label,
  description,
  balance,
  address,
}: {
  label: string;
  description: string;
  balance: string;
  address: string;
}) {
  return (
    <div className="rounded-lg border border-zinc-700/50 bg-zinc-800/50 p-4">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-sm font-medium text-white">{label}</p>
          <p className="text-xs text-zinc-500">{description}</p>
        </div>
        <p className="text-lg font-mono text-white">{balance} SOL</p>
      </div>
      <p className="mt-2 text-xs text-zinc-600 font-mono truncate">{address}</p>
    </div>
  );
}
