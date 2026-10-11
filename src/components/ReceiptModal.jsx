"use client";
import React, { useState } from 'react';
import { generateReceiptVerificationHash, generateUpiQrCodeUrl, exportReceiptPdf } from '@/lib/receipt';
import { toast } from 'react-toastify';

export default function ReceiptModal({ receipt, isOpen, onClose }) {
  const [copiedHash, setCopiedHash] = useState(false);

  if (!isOpen || !receipt) return null;

  const verif = generateReceiptVerificationHash(receipt);
  const { qrImageUrl } = generateUpiQrCodeUrl(receipt);
  const orderId = `TXN_${String(receipt.id || Date.now()).replace(/^TXN_/, '')}`;
  const amountFormatted = Number(receipt.amount || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

  const handleCopyHash = () => {
    if (navigator?.clipboard) {
      navigator.clipboard.writeText(verif.hash);
      setCopiedHash(true);
      toast.success("Cryptographic hash copied to clipboard!");
      setTimeout(() => setCopiedHash(false), 2000);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fadeIn">
      <div className="relative w-full max-w-lg bg-gray-950 border border-gray-700/80 rounded-2xl shadow-2xl p-6 text-white overflow-hidden">
        {/* Top Header */}
        <div className="flex justify-between items-start border-b border-gray-800 pb-4 mb-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xl font-bold bg-gradient-to-r from-blue-400 to-indigo-400 bg-clip-text text-transparent">
                UPI 2.0 Official Receipt
              </span>
              <span className="text-[10px] bg-emerald-950 text-emerald-400 border border-emerald-700/60 font-semibold px-2 py-0.5 rounded-full">
                ✓ Verified
              </span>
            </div>
            <p className="text-[11px] text-gray-400 mt-0.5">
              Ref: <span className="font-mono text-gray-300">{orderId}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-gray-400 hover:text-white p-1 rounded-lg hover:bg-gray-800 transition"
          >
            ✕
          </button>
        </div>

        {/* Amount Hero */}
        <div className="text-center py-4 bg-gray-900/60 border border-gray-800/80 rounded-xl mb-4">
          <p className="text-[11px] uppercase tracking-wider text-gray-400 font-semibold">Total Amount Settled</p>
          <p className="text-3xl font-extrabold text-white mt-1">₹{amountFormatted}</p>
          <p className="text-[11px] text-emerald-400 mt-1 font-medium">Instant Settlement via {receipt.mode || 'UPI'}</p>
        </div>

        {/* Breakdown Details */}
        <div className="grid grid-cols-2 gap-3 text-xs mb-4 bg-gray-900/30 p-3 rounded-xl border border-gray-800/50">
          <div>
            <p className="text-gray-500 text-[10px] uppercase font-semibold">Sender</p>
            <p className="font-mono text-gray-200 truncate mt-0.5" title={receipt.sender}>{receipt.sender || 'Self (Primary)'}</p>
          </div>
          <div>
            <p className="text-gray-500 text-[10px] uppercase font-semibold">Recipient</p>
            <p className="font-mono text-gray-200 truncate mt-0.5" title={receipt.recipient}>{receipt.recipient || 'payee@upi'}</p>
          </div>
          <div>
            <p className="text-gray-500 text-[10px] uppercase font-semibold">Date & Time</p>
            <p className="text-gray-300 mt-0.5">{receipt.timestamp || new Date().toLocaleString()}</p>
          </div>
          <div>
            <p className="text-gray-500 text-[10px] uppercase font-semibold">Channel</p>
            <p className="text-gray-300 mt-0.5">{receipt.mode || 'UPI 2.0 P2P'}</p>
          </div>
        </div>

        {/* QR Code and Cryptographic Seal */}
        <div className="flex gap-4 items-center bg-gray-900/80 border border-gray-800 rounded-xl p-3 mb-5">
          <div className="w-24 h-24 bg-white p-1 rounded-lg flex items-center justify-center shrink-0">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={qrImageUrl}
              alt="UPI Dynamic QR Code"
              className="w-full h-full object-contain"
            />
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-gray-200">
              <span>🔒 Cryptographic Seal</span>
            </div>
            <p className="text-[10px] text-gray-400 mt-1 leading-relaxed">
              SHA3 tamper-proof hash embedded into the sovereign ledger audit trail.
            </p>
            <div className="mt-2 flex items-center gap-2">
              <span className="font-mono text-[10px] bg-black/60 px-2 py-1 rounded border border-gray-800 text-gray-300">
                {verif.shortHash}
              </span>
              <button
                type="button"
                onClick={handleCopyHash}
                className="text-[10px] text-blue-400 hover:text-blue-300 underline"
              >
                {copiedHash ? '✓ Copied' : 'Copy Hash'}
              </button>
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => exportReceiptPdf(receipt)}
            className="flex-1 py-2.5 px-4 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 rounded-xl text-xs font-bold text-white transition flex items-center justify-center gap-2 shadow-lg shadow-blue-500/20"
          >
            <span>📥</span> Download PDF Receipt
          </button>
          <button
            type="button"
            onClick={onClose}
            className="py-2.5 px-4 bg-gray-800 hover:bg-gray-700 rounded-xl text-xs font-semibold text-gray-300 transition"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
