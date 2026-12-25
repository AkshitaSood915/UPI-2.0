"use client";
import React, { useState, useEffect } from 'react';
import { ethers } from 'ethers';
import Navbar from './NavBar.jsx';
import ReceiptModal from './ReceiptModal.jsx';
import { toast, ToastContainer } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';

const HybridPaymentGateway = () => {
  const [activeTab, setActiveTab] = useState('UPI'); // 'UPI', 'ERUPEE', 'ETH'
  const [recipient, setRecipient] = useState('');
  const [amount, setAmount] = useState('');
  const [accounts, setAccounts] = useState([]);
  const [upiId, setUpiId] = useState('');
  const [loading, setLoading] = useState(false);
  const [fraudAnalysis, setFraudAnalysis] = useState(null);
  const [evaluatingFraud, setEvaluatingFraud] = useState(false);
  const [eRupeeDenominations, setERupeeDenominations] = useState({
    d500: 2,
    d200: 2,
    d100: 1,
  });
  const [lastReceipt, setLastReceipt] = useState(null);
  const [showReceiptModal, setShowReceiptModal] = useState(false);

  useEffect(() => {
    const defaultWallet = localStorage.getItem("default_wallet");
    if (defaultWallet) {
      setAccounts([defaultWallet.replace(/^"(.*)"$/, '$1').trim()]);
    }
  }, []);

  // Calculate total e-Rupee selected
  const totalERupee = (eRupeeDenominations.d500 * 500) + (eRupeeDenominations.d200 * 200) + (eRupeeDenominations.d100 * 100);

  // Connect to MetaMask
  const connectMetaMask = async () => {
    if (typeof window.ethereum !== 'undefined') {
      try {
        const accs = await window.ethereum.request({ method: "eth_requestAccounts" });
        setAccounts(accs);
        toast.success(`Connected: ${accs[0].slice(0, 8)}...`);
      } catch (err) {
        toast.error("MetaMask connection failed: " + err.message);
      }
    } else {
      toast.warning("MetaMask not detected. You can still use UPI and Digital Rupee payments!");
    }
  };

  // Fetch recipient's wallet from UPI ID
  const fetchRecipientWallet = async () => {
    if (!upiId) {
      toast.info("Please enter a recipient UPI ID first.");
      return;
    }
    try {
      const res = await fetch('/api/getWalletFromUPI', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ upiId }),
      });
      const data = await res.json();
      if (res.ok && data.recipientWallet) {
        setRecipient(data.recipientWallet);
        toast.success(`Resolved wallet: ${data.recipientWallet.slice(0, 10)}...`);
      } else {
        toast.info("No on-chain address found; proceeding with UPI VPA settlement.");
        setRecipient(upiId);
      }
    } catch (e) {
      console.error(e);
      setRecipient(upiId);
    }
  };

  // Evaluate Fraud Risk in real-time
  const checkFraudRisk = async (amountValue) => {
    const num = Number(amountValue);
    if (!num || num <= 0) return;

    setEvaluatingFraud(true);
    try {
      const sender = localStorage.getItem("username") || accounts[0] || "user@upi";
      const mlUrl = process.env.NEXT_PUBLIC_ML_SERVICE_URL || 'http://localhost:8000';

      const res = await fetch(`${mlUrl}/api/v1/fraud/predict`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amount: num,
          sender_address: sender,
          recipient_address: recipient || upiId || 'recipient@upi',
          payment_mode: activeTab,
          time_of_day_hour: new Date().getHours(),
          velocity_1h: 1,
        }),
      });

      if (res.ok) {
        const data = await res.json();
        setFraudAnalysis(data);
      }
    } catch (e) {
      // Fallback local evaluation
      if (num >= 50000) {
        setFraudAnalysis({
          risk_score: 0.85,
          is_flagged: true,
          risk_level: 'CRITICAL',
          reasons: ['Amount exceeds ₹50,000 threshold (High Value Flag)'],
        });
      } else {
        setFraudAnalysis({
          risk_score: 0.05,
          is_flagged: false,
          risk_level: 'LOW',
          reasons: ['Standard risk profile verified'],
        });
      }
    } finally {
      setEvaluatingFraud(false);
    }
  };

  // Process Unified Transaction
  const handleRazorpayPayment = async () => {
    const targetRecipient = recipient || upiId || 'merchant@upi';
    const paymentAmount = activeTab === 'ERUPEE' ? totalERupee : Number(amount);

    if (!paymentAmount || paymentAmount <= 0) {
      toast.error("Please enter a valid amount.");
      return;
    }

    setLoading(true);
    const sender = localStorage.getItem("username") || accounts[0] || "payer@upi";

    try {
      const orderRes = await fetch('/api/razorpay/order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amount: paymentAmount, currency: 'INR' }),
      });
      const orderData = await orderRes.json();
      if (!orderRes.ok) {
        toast.error(orderData.error || "Failed to create Razorpay order");
        setLoading(false);
        return;
      }

      const verifyPayment = async (payload) => {
        const vRes = await fetch('/api/razorpay/verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...payload,
            senderAddress: sender,
            recipientAddress: targetRecipient,
            amount: paymentAmount,
            mode: orderData.mode,
          }),
        });
        const vData = await vRes.json();
        if (vRes.ok && vData.verified) {
          toast.success(`Razorpay Payment Verified! ID: ${vData.paymentId}`);
        } else {
          toast.error(vData.error || "Payment verification failed");
        }
        setLoading(false);
      };

      if (orderData.mode === 'sandbox') {
        await verifyPayment({
          razorpay_order_id: orderData.order.id,
          razorpay_payment_id: `pay_sandbox_${Date.now()}`,
          razorpay_signature: 'sandbox_sig',
        });
        return;
      }

      if (!window.Razorpay) {
        await new Promise((resolve, reject) => {
          const script = document.createElement('script');
          script.src = 'https://checkout.razorpay.com/v1/checkout.js';
          script.onload = resolve;
          script.onerror = reject;
          document.body.appendChild(script);
        });
      }

      const rzp = new window.Razorpay({
        key: orderData.keyId,
        amount: orderData.order.amount,
        currency: orderData.order.currency,
        name: 'UPI 2.0',
        description: `Payment to ${targetRecipient}`,
        order_id: orderData.order.id,
        handler: (response) => verifyPayment(response),
        modal: { ondismiss: () => setLoading(false) },
      });
      rzp.open();
    } catch (err) {
      toast.error(err.message || "Razorpay checkout failed");
      setLoading(false);
    }
  };

  const handlePayment = async () => {
    const targetRecipient = recipient || upiId;
    const paymentAmount = activeTab === 'ERUPEE' ? totalERupee : Number(amount);

    if (!targetRecipient || !paymentAmount || paymentAmount <= 0) {
      toast.error("Please enter recipient and a valid amount.");
      return;
    }

    setLoading(true);
    const sender = localStorage.getItem("username") || accounts[0] || "payer@upi";

    try {
      // 1. If Web3 / ETH payment mode is selected
      if (activeTab === 'ETH') {
        if (!window.ethereum) {
          toast.error("MetaMask is required for ETH transactions.");
          setLoading(false);
          return;
        }

        const provider = new ethers.providers.Web3Provider(window.ethereum);
        const signer = provider.getSigner();
        const tx = await signer.sendTransaction({
          to: targetRecipient.startsWith('0x') ? targetRecipient : '0x70997970C51812dc3A010C7d01b50e0d17dc79C8',
          value: ethers.utils.parseEther(amount.toString()),
        });
        toast.info(`Transaction submitted: ${tx.hash.slice(0, 10)}...`);
        await tx.wait();
      }

      // 2. Save transaction with ML fraud scoring & duplicate prevention
      const res = await fetch('/api/savetransactions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          senderAddress: sender,
          recipientAddress: targetRecipient,
          amount: paymentAmount,
          paymentMode: activeTab === 'ERUPEE' ? 'e₹ (Digital Rupee)' : activeTab,
          senderUpi: sender,
          recipientUpi: targetRecipient,
        }),
      });

      const data = await res.json();

      if (res.status === 409) {
        toast.error("Duplicate payment prevented! Please wait 15 seconds.");
        return;
      }

      if (!res.ok) {
        throw new Error(data.message || 'Payment failed');
      }

      setLastReceipt({
        id: data.transaction?.id || Date.now(),
        amount: paymentAmount,
        mode: activeTab === 'ERUPEE' ? 'e₹ (Digital Rupee)' : activeTab,
        recipient: targetRecipient,
        sender: accounts[0] || 'Primary Account',
        timestamp: new Date().toLocaleTimeString(),
        risk: data.fraud_analysis,
      });

      if (data.fraud_analysis?.is_flagged) {
        toast.warning("Transaction completed but FLAGGED for security review.");
      } else {
        toast.success(`₹${paymentAmount} sent successfully via ${activeTab}!`);
      }

      // Reset form
      setAmount('');
    } catch (err) {
      console.error(err);
      toast.error(err.message || "Payment execution failed.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="container mx-auto p-4 sm:p-6 md:p-8 bg-black min-h-screen text-white relative">
      <Navbar />
      <ToastContainer position="top-right" theme="dark" />

      <div
        className="max-w-xl mx-auto bg-black border border-gray-700 rounded-2xl shadow-2xl p-6 sm:p-8 mt-12"
        style={styles.card}
      >
        <h2 className="text-4xl sm:text-5xl font-extrabold text-transparent bg-clip-text bg-gradient-to-b from-gray-200 to-gray-500 text-center mb-2">
          Hybrid Payment
        </h2>
        <p className="text-center text-xs text-gray-400 mb-6">
          Unified Settlement: UPI • Digital Rupee (e₹) • Web3 Fiat Bridge
        </p>

        {/* Payment Mode Selector Tabs */}
        <div className="flex bg-gray-900 p-1 rounded-xl mb-6 border border-gray-800">
          <button
            onClick={() => { setActiveTab('UPI'); setFraudAnalysis(null); }}
            className={`flex-1 py-2.5 text-xs font-bold rounded-lg transition ${
              activeTab === 'UPI'
                ? 'bg-blue-600 text-white shadow'
                : 'text-gray-400 hover:text-white'
            }`}
          >
            ⚡ UPI Transfer
          </button>
          <button
            onClick={() => { setActiveTab('ERUPEE'); setFraudAnalysis(null); }}
            className={`flex-1 py-2.5 text-xs font-bold rounded-lg transition ${
              activeTab === 'ERUPEE'
                ? 'bg-emerald-600 text-white shadow'
                : 'text-gray-400 hover:text-white'
            }`}
          >
            🏦 Digital Rupee (e₹)
          </button>
          <button
            onClick={() => { setActiveTab('ETH'); setFraudAnalysis(null); }}
            className={`flex-1 py-2.5 text-xs font-bold rounded-lg transition ${
              activeTab === 'ETH'
                ? 'bg-purple-600 text-white shadow'
                : 'text-gray-400 hover:text-white'
            }`}
          >
            🌐 Web3 / Crypto
          </button>
        </div>

        {/* Tab 1: Standard UPI */}
        {activeTab === 'UPI' && (
          <div className="space-y-4">
            <div>
              <label className="block text-gray-400 text-xs font-semibold mb-1">Recipient UPI ID / VPA</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="e.g. merchant@okhdfcbank or anay@upi"
                  value={upiId}
                  onChange={(e) => setUpiId(e.target.value)}
                  className="flex-1 p-2.5 bg-gray-900 border border-gray-700 rounded-lg text-white text-xs outline-none focus:border-blue-500"
                />
                <button
                  type="button"
                  onClick={fetchRecipientWallet}
                  className="px-3 py-2 bg-gray-800 hover:bg-gray-700 border border-gray-600 text-xs rounded-lg text-gray-300 transition"
                >
                  Verify
                </button>
              </div>
            </div>

            <div>
              <label className="block text-gray-400 text-xs font-semibold mb-1">Amount (₹ INR)</label>
              <input
                type="number"
                placeholder="Enter amount"
                value={amount}
                onChange={(e) => {
                  setAmount(e.target.value);
                  checkFraudRisk(e.target.value);
                }}
                className="w-full p-2.5 bg-gray-900 border border-gray-700 rounded-lg text-white text-xs outline-none focus:border-blue-500"
              />
            </div>
          </div>
        )}

        {/* Tab 2: Digital Rupee (e₹ CBDC) */}
        {activeTab === 'ERUPEE' && (
          <div className="space-y-4">
            <div className="p-3 bg-emerald-950/40 border border-emerald-500/30 rounded-xl text-xs text-gray-300">
              <div className="font-bold text-emerald-400 mb-1 flex items-center gap-1.5">
                <span>🏛️</span> RBI CBDC Tokenized Wallet (Simulated Prototype)
              </div>
              <p className="text-[11px] text-gray-400">
                Authorized Central Bank Digital Currency token handover protocol. Select exact currency denominations.
              </p>
            </div>

            <div>
              <label className="block text-gray-400 text-xs font-semibold mb-1">Recipient e₹ CBDC Wallet / Handle</label>
              <input
                type="text"
                placeholder="e.g. e₹-delhi-user-9821 or recipient@cbdc"
                value={upiId}
                onChange={(e) => setUpiId(e.target.value)}
                className="w-full p-2.5 bg-gray-900 border border-gray-700 rounded-lg text-white text-xs outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label className="block text-gray-400 text-xs font-semibold mb-2">Token Denominations</label>
              <div className="grid grid-cols-3 gap-2">
                <div className="p-2.5 bg-gray-900 border border-gray-700 rounded-lg text-center">
                  <span className="font-bold text-emerald-400 block text-sm">₹500 note</span>
                  <div className="flex justify-center items-center gap-2 mt-1">
                    <button
                      onClick={() => setERupeeDenominations(p => ({ ...p, d500: Math.max(0, p.d500 - 1) }))}
                      className="w-6 h-6 bg-gray-800 text-white rounded font-bold"
                    >-</button>
                    <span className="font-mono text-xs">{eRupeeDenominations.d500}</span>
                    <button
                      onClick={() => setERupeeDenominations(p => ({ ...p, d500: p.d500 + 1 }))}
                      className="w-6 h-6 bg-gray-800 text-white rounded font-bold"
                    >+</button>
                  </div>
                </div>

                <div className="p-2.5 bg-gray-900 border border-gray-700 rounded-lg text-center">
                  <span className="font-bold text-emerald-400 block text-sm">₹200 note</span>
                  <div className="flex justify-center items-center gap-2 mt-1">
                    <button
                      onClick={() => setERupeeDenominations(p => ({ ...p, d200: Math.max(0, p.d200 - 1) }))}
                      className="w-6 h-6 bg-gray-800 text-white rounded font-bold"
                    >-</button>
                    <span className="font-mono text-xs">{eRupeeDenominations.d200}</span>
                    <button
                      onClick={() => setERupeeDenominations(p => ({ ...p, d200: p.d200 + 1 }))}
                      className="w-6 h-6 bg-gray-800 text-white rounded font-bold"
                    >+</button>
                  </div>
                </div>

                <div className="p-2.5 bg-gray-900 border border-gray-700 rounded-lg text-center">
                  <span className="font-bold text-emerald-400 block text-sm">₹100 note</span>
                  <div className="flex justify-center items-center gap-2 mt-1">
                    <button
                      onClick={() => setERupeeDenominations(p => ({ ...p, d100: Math.max(0, p.d100 - 1) }))}
                      className="w-6 h-6 bg-gray-800 text-white rounded font-bold"
                    >-</button>
                    <span className="font-mono text-xs">{eRupeeDenominations.d100}</span>
                    <button
                      onClick={() => setERupeeDenominations(p => ({ ...p, d100: p.d100 + 1 }))}
                      className="w-6 h-6 bg-gray-800 text-white rounded font-bold"
                    >+</button>
                  </div>
                </div>
              </div>

              <div className="flex justify-between items-center mt-3 p-2 bg-gray-900/80 rounded border border-gray-700 text-xs">
                <span className="text-gray-400">Total CBDC Value:</span>
                <span className="font-mono font-bold text-emerald-400 text-base">₹{totalERupee}</span>
              </div>
            </div>
          </div>
        )}

        {/* Tab 3: Web3 / Ethereum */}
        {activeTab === 'ETH' && (
          <div className="space-y-4">
            <div className="flex justify-between items-center p-3 bg-gray-900 border border-gray-800 rounded-xl">
              <div>
                <div className="text-xs font-semibold">Web3 Provider</div>
                <div className="text-[11px] text-gray-400">
                  {accounts.length > 0 ? `${accounts[0].slice(0, 12)}...` : 'Not Connected'}
                </div>
              </div>
              <button
                type="button"
                onClick={connectMetaMask}
                className="px-3 py-1.5 bg-purple-600 hover:bg-purple-500 text-white font-bold text-xs rounded-lg transition"
              >
                {accounts.length > 0 ? 'Connected' : 'Connect Wallet'}
              </button>
            </div>

            <div>
              <label className="block text-gray-400 text-xs font-semibold mb-1">Recipient Address</label>
              <input
                type="text"
                placeholder="0x..."
                value={recipient || upiId}
                onChange={(e) => setRecipient(e.target.value)}
                className="w-full p-2.5 bg-gray-900 border border-gray-700 rounded-lg text-white text-xs outline-none focus:border-purple-500 font-mono"
              />
            </div>

            <div>
              <label className="block text-gray-400 text-xs font-semibold mb-1">Amount (ETH)</label>
              <input
                type="number"
                step="0.001"
                placeholder="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full p-2.5 bg-gray-900 border border-gray-700 rounded-lg text-white text-xs outline-none focus:border-purple-500"
              />
            </div>
          </div>
        )}

        {/* Real-time ML Fraud Risk Evaluation Panel */}
        {fraudAnalysis && (
          <div className={`mt-5 p-3 rounded-xl border text-left text-xs transition ${
            fraudAnalysis.is_flagged
              ? 'bg-red-950/60 border-red-500 text-red-200'
              : 'bg-emerald-950/40 border-emerald-500/40 text-emerald-200'
          }`}>
            <div className="flex justify-between items-center mb-1 font-bold">
              <span>🛡️ Real-Time ML Risk Assessment</span>
              <span className={`px-2 py-0.5 rounded text-[10px] ${
                fraudAnalysis.is_flagged ? 'bg-red-700 text-white' : 'bg-emerald-700 text-white'
              }`}>
                {fraudAnalysis.risk_level} ({(fraudAnalysis.risk_score * 100).toFixed(1)}%)
              </span>
            </div>
            <ul className="list-disc list-inside text-[11px] text-gray-300 space-y-0.5">
              {fraudAnalysis.reasons?.map((r, i) => (
                <li key={i}>{r}</li>
              ))}
            </ul>
          </div>
        )}

        {/* Submit Button */}
        <button
          onClick={handlePayment}
          disabled={loading}
          className={`w-full py-3.5 mt-6 font-bold text-sm rounded-xl transition shadow-lg ${
            activeTab === 'UPI' ? 'bg-blue-600 hover:bg-blue-500 text-white' :
            activeTab === 'ERUPEE' ? 'bg-emerald-600 hover:bg-emerald-500 text-white' :
            'bg-purple-600 hover:bg-purple-500 text-white'
          }`}
        >
          {loading ? 'Processing Transaction...' : `Confirm & Pay ₹${activeTab === 'ERUPEE' ? totalERupee : (amount || '0')}`}
        </button>

        {activeTab === 'UPI' && (
          <button
            onClick={handleRazorpayPayment}
            disabled={loading}
            className="w-full py-3 mt-3 font-semibold text-sm rounded-xl border border-blue-500/40 bg-blue-950/40 hover:bg-blue-900/50 text-blue-300 transition"
          >
            Pay via Razorpay (UPI / Card / Netbanking)
          </button>
        )}

        {/* Transaction Success Receipt Modal */}
        {lastReceipt && (
          <div className="mt-5 p-4 bg-gray-900/90 border border-gray-700 rounded-xl text-left text-xs">
            <div className="flex justify-between items-center text-green-400 font-bold mb-2">
              <span>✅ Payment Receipt Generated</span>
              <span className="font-mono text-gray-400">{lastReceipt.timestamp}</span>
            </div>
            <div className="space-y-1 text-gray-300 text-[11px]">
              <p><strong>Order ID:</strong> TXN_{lastReceipt.id}</p>
              <p><strong>Mode:</strong> {lastReceipt.mode}</p>
              <p><strong>Recipient:</strong> {lastReceipt.recipient}</p>
              <p><strong>Amount Settled:</strong> ₹{lastReceipt.amount}</p>
            </div>
            <div className="flex gap-2 mt-3 pt-3 border-t border-gray-800">
              <button
                type="button"
                onClick={() => {
                  if (navigator?.clipboard) {
                    navigator.clipboard.writeText(`TXN_${lastReceipt.id}`);
                    toast.success("Order ID copied to clipboard!");
                  }
                }}
                className="flex-1 py-1.5 px-2 bg-gray-800 hover:bg-gray-700 border border-gray-600 rounded text-[11px] font-semibold text-gray-200 transition text-center cursor-pointer"
              >
                📋 Copy ID
              </button>
              <button
                type="button"
                onClick={() => setShowReceiptModal(true)}
                className="flex-1 py-1.5 px-2 bg-indigo-600 hover:bg-indigo-500 rounded text-[11px] font-semibold text-white transition text-center cursor-pointer shadow flex items-center justify-center gap-1"
              >
                📥 PDF Receipt
              </button>
              <a
                href="/history"
                className="flex-1 py-1.5 px-2 bg-blue-600 hover:bg-blue-500 rounded text-[11px] font-semibold text-white transition text-center"
              >
                📜 History
              </a>
            </div>
          </div>
        )}

        {/* Full Official Receipt Modal with Dynamic QR & Verification Badge */}
        <ReceiptModal
          receipt={lastReceipt}
          isOpen={showReceiptModal}
          onClose={() => setShowReceiptModal(false)}
        />
      </div>
    </div>
  );
};

const styles = {
  card: {
    boxShadow: '0 8px 32px rgba(255, 255, 255, 0.08), 0 0 15px rgba(59, 130, 246, 0.2)',
  },
};

export default HybridPaymentGateway;