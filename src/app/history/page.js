"use client";
import React, { useEffect, useState } from "react";
import Navbar from '@/components/NavBar.jsx';
import ReceiptModal from '@/components/ReceiptModal.jsx';
import { useRouter } from 'next/navigation';

const TransactionHistory = () => {
  const [transactions, setTransactions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [filterMode, setFilterMode] = useState("ALL");
  const [selectedReceipt, setSelectedReceipt] = useState(null);
  const [showReceiptModal, setShowReceiptModal] = useState(false);

  const fetchTransactions = async () => {
    const username = localStorage.getItem("username");
    const cleanUser = username ? username.replace(/^"(.*)"$/, '$1').trim() : "";

    let walletAccounts = [];
    try {
      const walletsData = localStorage.getItem("wallet");
      if (walletsData) {
        const wallets = JSON.parse(walletsData);
        if (Array.isArray(wallets)) {
          walletAccounts = wallets.map(w => w.account || w);
        }
      }
    } catch (e) {
      console.warn("Could not parse wallet storage:", e);
    }

    if (cleanUser) {
      walletAccounts.push(cleanUser);
    }

    try {
      const res = await fetch("/api/transactions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          wallets: walletAccounts,
          username: cleanUser,
        }),
      });

      const data = await res.json();
      if (res.ok) {
        setTransactions(data.transactions || []);
      } else {
        setError(data.error || "Failed to fetch transactions.");
      }
    } catch (err) {
      console.error("Error fetching transactions:", err);
      setError("An unexpected error occurred while loading transactions.");
    } finally {
      setLoading(false);
    }
  };

  const router = useRouter();

  useEffect(() => {
    const token = localStorage.getItem("token");
    if (!token) {
      router.push("/login");
      return;
    }
    fetchTransactions();
  }, [router]);

  const filteredTransactions = transactions.filter((tx) => {
    const query = searchQuery.toLowerCase();
    const sender = (tx.sender_address || "").toLowerCase();
    const recipient = (tx.recipient_address || "").toLowerCase();
    const mode = (tx.payment_mode || "").toLowerCase();
    const matchesSearch = sender.includes(query) || recipient.includes(query) || mode.includes(query);

    if (filterMode === "ALL") return matchesSearch;
    if (filterMode === "FLAGGED") return matchesSearch && (tx.fraud_flagged || tx.status === 'FLAGGED_FOR_REVIEW');
    if (filterMode === "UPI") return matchesSearch && (tx.payment_mode?.includes('UPI'));
    if (filterMode === "ERUPEE") return matchesSearch && (tx.payment_mode?.includes('Rupee') || tx.payment_mode?.includes('e₹'));
    return matchesSearch;
  });

  return (
    <div className="bg-black min-h-screen text-white p-4 sm:p-6 md:p-8">
      <Navbar />

      <div className="max-w-6xl mx-auto mt-6">
        <h1 className="text-4xl sm:text-6xl font-extrabold text-transparent bg-clip-text bg-gradient-to-b from-gray-200 to-gray-500 text-center mb-2">
          Transaction History
        </h1>
        <p className="text-center text-xs text-gray-400 mb-8">
          Hybrid Audit Log: Fiat • CBDC • Anytime ATM • ML Risk Scores
        </p>

        {/* Filter and Search Toolbar */}
        <div className="flex flex-wrap gap-3 justify-between items-center bg-gray-900/80 border border-gray-800 p-4 rounded-xl mb-6 shadow">
          <input
            type="text"
            placeholder="🔍 Search by Sender, Recipient, or Mode..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="flex-1 min-w-[240px] p-2.5 bg-gray-950 border border-gray-700 rounded-lg text-xs text-white outline-none focus:border-blue-500"
          />

          <div className="flex gap-2">
            {['ALL', 'UPI', 'ERUPEE', 'FLAGGED'].map((mode) => (
              <button
                key={mode}
                onClick={() => setFilterMode(mode)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition ${
                  filterMode === mode
                    ? mode === 'FLAGGED' ? 'bg-red-700 text-white' : 'bg-blue-600 text-white'
                    : 'bg-gray-800 text-gray-400 hover:text-white'
                }`}
              >
                {mode === 'ALL' ? 'All Transactions' :
                 mode === 'ERUPEE' ? 'Digital Rupee' :
                 mode === 'FLAGGED' ? '🚩 Flagged' : mode}
              </button>
            ))}
          </div>
        </div>

        {/* Content Table / Cards */}
        {loading ? (
          <div className="text-center py-16 text-gray-400">
            <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-blue-500 mx-auto mb-3"></div>
            <p className="text-xs">Loading transaction records...</p>
          </div>
        ) : error ? (
          <div className="p-6 bg-red-950/40 border border-red-500/40 rounded-xl text-center text-red-300 text-xs">
            {error}
          </div>
        ) : filteredTransactions.length === 0 ? (
          <div className="p-12 bg-gray-900/40 border border-gray-800 rounded-xl text-center text-gray-400 text-xs">
            No transaction records found matching your filters. Make a payment or complete an Anytime ATM cash-out to see entries here!
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-gray-800 bg-gray-950/70 shadow-2xl">
            <table className="min-w-full divide-y divide-gray-800 text-left text-xs">
              <thead className="bg-gray-900/90 text-gray-400 font-semibold uppercase tracking-wider text-[11px]">
                <tr>
                  <th className="py-3 px-4">Tx ID</th>
                  <th className="py-3 px-4">Sender</th>
                  <th className="py-3 px-4">Recipient</th>
                  <th className="py-3 px-4">Amount</th>
                  <th className="py-3 px-4">Mode</th>
                  <th className="py-3 px-4">ML Risk Score</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Timestamp</th>
                  <th className="py-3 px-4">Receipt</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-900 text-gray-300 font-sans">
                {filteredTransactions.map((tx) => {
                  const isFlagged = tx.fraud_flagged || tx.status === 'FLAGGED_FOR_REVIEW';
                  const riskScore = Number(tx.risk_score || 0);

                  return (
                    <tr key={tx.id} className="hover:bg-gray-900/50 transition">
                      <td className="py-3 px-4 font-mono text-gray-400">#{tx.id}</td>
                      <td className="py-3 px-4 font-mono font-medium text-white max-w-[150px] truncate" title={tx.sender_address}>
                        {tx.sender_address}
                      </td>
                      <td className="py-3 px-4 font-mono text-gray-300 max-w-[150px] truncate" title={tx.recipient_address}>
                        {tx.recipient_address}
                      </td>
                      <td className="py-3 px-4 font-bold text-white">
                        ₹{Number(tx.amount).toLocaleString('en-IN')}
                      </td>
                      <td className="py-3 px-4">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          tx.payment_mode?.includes('Rupee') || tx.payment_mode?.includes('e₹')
                            ? 'bg-emerald-950 text-emerald-300 border border-emerald-700/50'
                            : tx.payment_mode === 'ETH'
                            ? 'bg-purple-950 text-purple-300 border border-purple-700/50'
                            : 'bg-blue-950 text-blue-300 border border-blue-700/50'
                        }`}>
                          {tx.payment_mode || 'UPI'}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-1.5">
                          <div className={`w-2 h-2 rounded-full ${
                            riskScore >= 0.70 ? 'bg-red-500' :
                            riskScore >= 0.35 ? 'bg-yellow-500' : 'bg-green-500'
                          }`}></div>
                          <span className="font-mono text-[11px]">{(riskScore * 100).toFixed(1)}%</span>
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          isFlagged
                            ? 'bg-red-950 text-red-300 border border-red-700'
                            : 'bg-green-950 text-green-300 border border-green-700'
                        }`}>
                          {tx.status || 'SUCCESS'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-gray-400 text-[11px] whitespace-nowrap">
                        {new Date(tx.timestamp).toLocaleString()}
                      </td>
                      <td className="py-3 px-4">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedReceipt({
                              id: tx.id,
                              sender: tx.sender_address,
                              recipient: tx.recipient_address,
                              amount: tx.amount,
                              mode: tx.payment_mode || 'UPI',
                              timestamp: new Date(tx.timestamp).toLocaleString(),
                              status: tx.status,
                            });
                            setShowReceiptModal(true);
                          }}
                          className="px-2.5 py-1 bg-gray-900 hover:bg-gray-800 border border-gray-700 hover:border-gray-500 rounded text-[11px] font-semibold text-blue-400 hover:text-blue-300 transition flex items-center gap-1 cursor-pointer whitespace-nowrap shadow-sm"
                        >
                          📄 PDF
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Official Receipt & QR Export Modal */}
      <ReceiptModal
        receipt={selectedReceipt}
        isOpen={showReceiptModal}
        onClose={() => setShowReceiptModal(false)}
      />
    </div>
  );
};

export default TransactionHistory;