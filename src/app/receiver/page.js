"use client";
import React, { useState, useEffect } from 'react';
import dynamic from 'next/dynamic';
import NavBar from '../../components/NavBar.jsx';
import { useRouter } from 'next/navigation';
import { toast, ToastContainer } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';

// Dynamically import map with SSR disabled to prevent Leaflet window errors
const MapComponent = dynamic(() => import('../../components/MapComponent.jsx'), {
  ssr: false,
  loading: () => (
    <div className="flex items-center justify-center h-full min-h-[400px] bg-gray-900 text-gray-400 rounded-xl">
      <div className="text-center">
        <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-blue-500 mx-auto mb-3"></div>
        <p>Loading Interactive Map...</p>
      </div>
    </div>
  ),
});

const ReceiverPage = () => {
  const [receiverUpiId, setReceiverUpiId] = useState('');
  const [receiverAmount, setReceiverAmount] = useState('2000'); // Default ₹2,000 as per roadmap
  const [receiverLocation, setReceiverLocation] = useState(null);
  const [loading, setLoading] = useState(false);
  const [username, setUsername] = useState('');
  const [nearbyProviders, setNearbyProviders] = useState([]);
  const [optimalMatch, setOptimalMatch] = useState(null);
  const [activeRequest, setActiveRequest] = useState(null);
  const [paymentMode, setPaymentMode] = useState('UPI'); // 'UPI' or 'E_RUPEE'
  const [selectedProvider, setSelectedProvider] = useState(null);
  const [error, setError] = useState('');
  const router = useRouter();

  // Verify authentication and fetch username on mount
  useEffect(() => {
    const token = localStorage.getItem("token");
    if (!token) {
      toast.info("Please log in to access the Anytime ATM service.", { toastId: "auth-receiver" });
      router.push("/login");
      return;
    }
    const storedUsername = localStorage.getItem("username");
    if (storedUsername) {
      const cleanUser = storedUsername.replace(/^"(.*)"$/, '$1').trim();
      setUsername(cleanUser);
      setReceiverUpiId(cleanUser);
    }
  }, [router]);

  // Fetch location using browser geolocation with sensible fallback
  const getLocation = () => {
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          const { latitude, longitude } = position.coords;
          setReceiverLocation({ latitude, longitude });
          toast.success("Location acquired successfully!");
          setError('');
        },
        (err) => {
          // Provide default metro coordinates if permission denied
          console.warn("Geolocation warning, using demo coordinates:", err.message);
          const defaultLoc = { latitude: 28.6139, longitude: 77.2090 }; // Connaught Place, New Delhi
          setReceiverLocation(defaultLoc);
          toast.info("Using simulated metropolitan coordinates for testing.");
          setError('');
        },
        { enableHighAccuracy: true, timeout: 8000 }
      );
    } else {
      const defaultLoc = { latitude: 28.6139, longitude: 77.2090 };
      setReceiverLocation(defaultLoc);
    }
  };

  // Real-time SSE listener with fallback for request status changes
  useEffect(() => {
    if (!activeRequest || activeRequest.status === 'COMPLETED') return;

    let eventSource = null;
    try {
      eventSource = new EventSource(`/api/atm/stream?upiId=${encodeURIComponent(receiverUpiId)}`);

      eventSource.onmessage = (event) => {
        try {
          const payload = JSON.parse(event.data);
          if (payload?.data && Number(payload.data.id) === Number(activeRequest.id)) {
            const current = payload.data;
            if (current.status !== activeRequest.status) {
              setActiveRequest(current);
              if (current.status === 'ACCEPTED') {
                toast.success(`Provider ${current.provider_upi} accepted your ₹${current.amount} cash request!`);
              } else if (current.status === 'COMPLETED') {
                toast.success("Cash handover verified! Transaction completed.");
              }
            }
          }
        } catch (parseErr) {}
      };
    } catch (e) {
      console.warn("SSE initialization fallback:", e);
    }

    // Fallback sync every 15s in case connection drops
    const fallbackInterval = setInterval(async () => {
      try {
        const res = await fetch(`/api/atm?seekerUpi=${encodeURIComponent(receiverUpiId)}`);
        if (res.ok) {
          const data = await res.json();
          if (data.requests && data.requests.length > 0) {
            const current = data.requests.find(r => r.id === activeRequest.id) || data.requests[0];
            if (current && current.status !== activeRequest.status) {
              setActiveRequest(current);
              if (current.status === 'ACCEPTED') {
                toast.success(`Provider ${current.provider_upi} accepted your ₹${current.amount} cash request!`);
              } else if (current.status === 'COMPLETED') {
                toast.success("Cash handover verified! Transaction completed.");
              }
            }
          }
        }
      } catch (e) {
        console.error("Polling error:", e);
      }
    }, 15000);

    return () => {
      if (eventSource) eventSource.close();
      clearInterval(fallbackInterval);
    };
  }, [activeRequest, receiverUpiId]);

  // Submit cash-out request
  const handleReceiverSubmit = async () => {
    if (!receiverLocation || !receiverAmount || !receiverUpiId) {
      setError('Please fill in all fields and ensure location is fetched.');
      return;
    }

    if (isNaN(receiverAmount) || Number(receiverAmount) <= 0) {
      setError('Please enter a valid amount.');
      return;
    }

    setLoading(true);
    setError('');

    try {
      // 1. Search nearby providers and run graph optimization
      const searchRes = await fetch('/api/loc', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          latitude: receiverLocation.latitude,
          longitude: receiverLocation.longitude,
          upiId: receiverUpiId,
          amount: Number(receiverAmount),
          username: username,
        }),
      });

      const searchData = await searchRes.json();
      setNearbyProviders(searchData.nearbyUsers || []);
      setOptimalMatch(searchData.optimalMatch || (searchData.nearbyUsers && searchData.nearbyUsers[0]) || null);

      // 2. Create the Anytime ATM request in the backend
      const atmRes = await fetch('/api/atm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create',
          seekerUpi: receiverUpiId,
          seekerLat: receiverLocation.latitude,
          seekerLng: receiverLocation.longitude,
          amount: Number(receiverAmount),
          paymentMode,
        }),
      });

      const atmData = await atmRes.json();
      if (atmRes.ok) {
        setActiveRequest(atmData.request);
        toast.success(`Anytime ATM Request for ₹${receiverAmount} created! Searching providers...`);
      } else {
        throw new Error(atmData.message || 'Failed to create request');
      }

    } catch (err) {
      console.error('Submission error:', err);
      setError(err.message || 'Failed to submit request.');
      toast.error('Error creating cash request.');
    } finally {
      setLoading(false);
    }
  };

  // Seeker confirms payment to accepted provider
  const handleConfirmPayment = async () => {
    if (!activeRequest) return;
    setLoading(true);

    try {
      const res = await fetch('/api/atm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'confirm_payment',
          requestId: activeRequest.id,
          paymentMode,
          txHash: `TXN_${paymentMode}_${Date.now()}`,
        }),
      });

      const data = await res.json();
      if (res.ok) {
        setActiveRequest(data.request);
        toast.success(`Payment confirmed via ${paymentMode}! Share Handover PIN with provider.`);
      } else {
        toast.error(data.message || 'Payment confirmation failed');
      }
    } catch (e) {
      toast.error('Network error confirming payment');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={styles.pageContainer}>
      <NavBar />
      <ToastContainer position="top-right" theme="dark" />

      <div style={styles.contentContainer}>
        {/* Left side: Form & Workflow */}
        <div style={styles.formContainer}>
          <h2 style={styles.header}>Receiver</h2>
          <h2 style={styles.headerSub}>Section</h2>
          <p className="text-gray-400 text-sm mb-4">
            Anytime ATM • Instant P2P Cash-Out Logistics
          </p>

          {error && <p className="text-red-400 text-sm mb-3 bg-red-950/40 p-2 rounded">{error}</p>}

          <div className="space-y-3 text-left">
            <div>
              <label className="text-gray-400 text-xs font-semibold block mb-1">Seeker UPI ID / Identifier</label>
              <input
                type="text"
                placeholder="Enter UPI ID (e.g. anay@upi)"
                value={receiverUpiId}
                onChange={(e) => setReceiverUpiId(e.target.value)}
                style={styles.input}
              />
            </div>

            <div>
              <label className="text-gray-400 text-xs font-semibold block mb-1">Cash Request Amount (₹)</label>
              <input
                type="number"
                placeholder="Amount (default ₹2,000)"
                value={receiverAmount}
                onChange={(e) => setReceiverAmount(e.target.value)}
                style={styles.input}
              />
            </div>

            <div>
              <label className="text-gray-400 text-xs font-semibold block mb-1">Preferred Settlement Mode</label>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setPaymentMode('UPI')}
                  className={`flex-1 py-2 text-xs font-semibold rounded border transition ${
                    paymentMode === 'UPI'
                      ? 'bg-blue-600 border-blue-400 text-white'
                      : 'bg-gray-800 border-gray-700 text-gray-400 hover:bg-gray-700'
                  }`}
                >
                  ⚡ UPI Transfer
                </button>
                <button
                  type="button"
                  onClick={() => setPaymentMode('E_RUPEE')}
                  className={`flex-1 py-2 text-xs font-semibold rounded border transition ${
                    paymentMode === 'E_RUPEE'
                      ? 'bg-emerald-600 border-emerald-400 text-white'
                      : 'bg-gray-800 border-gray-700 text-gray-400 hover:bg-gray-700'
                  }`}
                >
                  🏦 Digital Rupee (e₹)
                </button>
              </div>
            </div>

            {receiverLocation && (
              <div className="bg-gray-900 border border-gray-700 p-2.5 rounded text-xs text-gray-300">
                <div className="flex justify-between items-center">
                  <span>📍 GPS Acquired</span>
                  <span className="text-blue-400 font-mono">
                    {receiverLocation.latitude.toFixed(4)}, {receiverLocation.longitude.toFixed(4)}
                  </span>
                </div>
              </div>
            )}

            <div style={styles.buttonContainer}>
              <button onClick={getLocation} type="button" style={styles.button}>
                Get Location
              </button>
              <button
                onClick={handleReceiverSubmit}
                disabled={loading}
                type="button"
                style={{ ...styles.button, backgroundColor: '#1d4ed8', color: '#ffffff' }}
              >
                {loading ? 'Finding Agents...' : 'Request ₹' + (receiverAmount || '2000')}
              </button>
            </div>
          </div>

          {/* Active Request Lifecycle Card */}
          {activeRequest && (
            <div className="mt-6 p-4 bg-gray-900/90 border border-blue-500/50 rounded-xl text-left shadow-lg">
              <div className="flex justify-between items-center mb-2">
                <span className="text-xs font-bold uppercase tracking-wider text-blue-400">
                  Request #{activeRequest.id}
                </span>
                <span className={`text-xs px-2 py-0.5 rounded font-bold ${
                  activeRequest.status === 'COMPLETED' ? 'bg-green-900 text-green-300' :
                  activeRequest.status === 'ACCEPTED' ? 'bg-yellow-900 text-yellow-300' :
                  activeRequest.status === 'PAYMENT_CONFIRMED' ? 'bg-purple-900 text-purple-300' :
                  'bg-blue-900 text-blue-300 animate-pulse'
                }`}>
                  {activeRequest.status}
                </span>
              </div>

              <div className="text-xs text-gray-300 space-y-1 mb-3">
                <p><strong>Amount:</strong> ₹{activeRequest.amount}</p>
                <p><strong>Provider:</strong> {activeRequest.provider_upi || 'Awaiting acceptance...'}</p>
                <p><strong>Payment Mode:</strong> {activeRequest.payment_mode || paymentMode}</p>
              </div>

              {/* Status Actions */}
              {activeRequest.status === 'PENDING' && (
                <div className="text-xs text-gray-400 italic bg-black/40 p-2 rounded">
                  Broadcasting request to nearby cash providers... Waiting for an agent to accept.
                </div>
              )}

              {activeRequest.status === 'ACCEPTED' && (
                <div className="space-y-2">
                  <p className="text-xs text-yellow-300 font-semibold">
                    Agent accepted! Confirm your digital payment to proceed with handover.
                  </p>
                  <button
                    onClick={handleConfirmPayment}
                    disabled={loading}
                    className="w-full py-2 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white font-bold text-xs rounded transition"
                  >
                    Confirm {paymentMode} Payment of ₹{activeRequest.amount}
                  </button>
                </div>
              )}

              {(activeRequest.status === 'PAYMENT_CONFIRMED' || activeRequest.status === 'COMPLETED') && (
                <div className="bg-black/60 border border-green-500/40 p-3 rounded-lg text-center">
                  <div className="text-xs text-gray-400 mb-1">Secret Handover PIN</div>
                  <div className="text-2xl font-mono font-bold tracking-widest text-emerald-400">
                    {activeRequest.handover_otp}
                  </div>
                  <div className="text-[11px] text-gray-400 mt-1">
                    {activeRequest.status === 'COMPLETED'
                      ? '✅ Cash Handover Verified & Completed!'
                      : 'Show this 4-digit PIN to provider ONLY after receiving physical cash.'}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Graph Optimizer Results */}
          {optimalMatch && (
            <div className="mt-4 p-3 bg-emerald-950/40 border border-emerald-500/30 rounded-lg text-left text-xs">
              <div className="font-bold text-emerald-400 flex items-center gap-1 mb-1">
                ⭐ Graph-Optimized Optimal Match
              </div>
              <div className="text-gray-300">
                <strong>Provider:</strong> {optimalMatch.upi_id}<br />
                <strong>Cash Reserve:</strong> ₹{optimalMatch.available_cash || 5000}<br />
                <strong>Reliability:</strong> {optimalMatch.reliability_score || 98}%<br />
                <strong>Distance:</strong> {optimalMatch.distance_km || 1.2} km (ETA: ~{optimalMatch.eta_minutes || 5} min)
              </div>
            </div>
          )}
        </div>

        {/* Vertical Divider */}
        <div className="hidden lg:block w-px bg-gray-700 mx-4" style={{ height: '70vh', margin: 'auto 0' }}></div>

        {/* Right side: Map & Provider Directory */}
        <div style={styles.mapContainer}>
          <div className="flex justify-between items-center mb-2 px-2 text-xs text-gray-400">
            <span>🗺️ Real-Time P2P Provider Radar</span>
            <span>{nearbyProviders.length} Nearby Agents</span>
          </div>

          <div className="h-[450px] w-full rounded-xl overflow-hidden border border-gray-700 shadow-2xl">
            <MapComponent
              userLocation={receiverLocation}
              providers={nearbyProviders}
              optimalProviderId={optimalMatch?.upi_id}
              onSelectProvider={(p) => {
                setSelectedProvider(p);
                toast.info(`Selected agent: ${p.upi_id}`);
              }}
            />
          </div>

          {/* Candidate Provider List */}
          {nearbyProviders.length > 0 && (
            <div className="mt-4 max-h-48 overflow-y-auto space-y-2 pr-1">
              {nearbyProviders.map((p, idx) => {
                const isOptimal = optimalMatch && p.upi_id === optimalMatch.upi_id;
                return (
                  <div
                    key={p.upi_id || idx}
                    className={`p-2.5 rounded-lg border text-left text-xs flex justify-between items-center transition ${
                      isOptimal
                        ? 'bg-blue-950/50 border-blue-500 text-blue-200'
                        : 'bg-gray-900 border-gray-800 text-gray-300 hover:border-gray-700'
                    }`}
                  >
                    <div>
                      <div className="font-bold flex items-center gap-1.5">
                        {p.upi_id}
                        {isOptimal && <span className="bg-blue-500 text-black text-[10px] px-1.5 py-0.2 rounded font-bold">BEST</span>}
                      </div>
                      <div className="text-[11px] text-gray-400 mt-0.5">
                        Cash: ₹{p.available_cash || 5000} • Reliability: {p.reliability_score || 95}%
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="font-mono text-gray-200">{p.distance_km ? `${p.distance_km} km` : 'Nearby'}</div>
                      <div className="text-[10px] text-gray-400">ETA ~{p.eta_minutes || 5}m</div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

const styles = {
  pageContainer: {
    backgroundColor: '#000000',
    minHeight: '100vh',
    padding: '20px',
  },
  contentContainer: {
    display: 'flex',
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    minHeight: '60vh',
    padding: '24px',
    border: '1px solid #374151',
    borderRadius: '16px',
    maxWidth: '1200px',
    margin: '30px auto',
    boxShadow: '0 8px 30px rgba(0, 0, 0, 0.8)',
    backgroundColor: '#0a0a0a',
  },
  formContainer: {
    flex: '1 1 380px',
    padding: '16px',
    textAlign: 'center',
  },
  mapContainer: {
    flex: '1 1 480px',
    padding: '16px',
  },
  header: {
    fontSize: '3.5rem',
    fontWeight: '800',
    background: 'linear-gradient(to bottom, #d1d5db, #374151)',
    WebkitBackgroundClip: 'text',
    color: 'transparent',
    lineHeight: '1',
  },
  headerSub: {
    fontSize: '3.5rem',
    fontWeight: '800',
    background: 'linear-gradient(to bottom, #9ca3af, #1f2937)',
    WebkitBackgroundClip: 'text',
    color: 'transparent',
    lineHeight: '1',
    marginBottom: '8px',
  },
  input: {
    width: '100%',
    padding: '10px 12px',
    backgroundColor: '#1f2937',
    color: '#ffffff',
    border: '1px solid #374151',
    borderRadius: '6px',
    fontSize: '13px',
    outline: 'none',
  },
  buttonContainer: {
    display: 'flex',
    gap: '12px',
    marginTop: '12px',
  },
  button: {
    flex: 1,
    padding: '10px 16px',
    backgroundColor: '#111827',
    color: '#9ca3af',
    border: '1px solid #374151',
    borderRadius: '6px',
    cursor: 'pointer',
    fontSize: '13px',
    fontWeight: '600',
    transition: 'all 0.2s',
  },
};

export default ReceiverPage;
