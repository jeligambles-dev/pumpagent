import PaymentButton from "./components/PaymentButton";
import AgentStatus from "./components/AgentStatus";

export default function Home() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-black font-sans">
      <main className="flex flex-col items-center gap-8 p-8">
        <h1 className="text-4xl font-bold text-white">OpenPump</h1>
        <p className="text-zinc-400 text-center max-w-md">
          Connect your wallet and pay 0.01 SOL to access the agent service.
        </p>
        <PaymentButton />
        <AgentStatus />
      </main>
    </div>
  );
}
