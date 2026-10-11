"use client";
import React, { useState, useEffect, useCallback } from 'react';
import dynamic from 'next/dynamic';
import NavBar from '../../components/NavBar.jsx';
import { useRouter } from 'next/navigation';
import { toast, ToastContainer } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';

// Dynamically import Leaflet map with SSR disabled
const MapComponent = dynamic(() => import('../../components/MapComponent.jsx'), {
  ssr: false,
  loading: () => (
    <div className="flex items-center justify-center h-full min-h-[400px] bg-gray-900 text-gray-400 rounded-xl">
      <div className="text-center">
        <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-emerald-500 mx-auto mb-3"></div>
        <p>Loading Provider Radar Map...</p>
      </div>
    </div>
  ),
});

const LenderPage = () => {
  const [upiId, setUpiId] = useState('');
  const [lenderLocation, setLenderLocation] = useState(null);
  const [availableCash, setAvailableCash] = useState('10000'); // Provider cash reserve
  const [isLendingActive, setIsLendingActive] = useState(true);
  const [loading, setLoading] = useState(false);
  const [incomingRequests, setIncomingRequests] = useState([]);
  const [activeRequest, setActiveRequest] = useState(null);
  const [handoverOtp, setHandoverOtp] = useState('');
  const [verifyingOtp, setVerifyingOtp] = useState(false);
  const router = useRouter();

  // Verify authentication and initialize UPI ID from localStorage
  useEffect(() => {
    const token = localStorage.getItem("token");
    if (!token) {
      toast.info("Please log in to access the Anytime ATM Provider service.", { toastId: "auth-lender" });
      router.push("/login");
      return;
    }
    const stored = localStorage.getItem("username");
    if (stored) {
      const cleanUser = stored.replace(/^"(.*)"$/, '$1').trim();
      setUpiId(cleanUser);
    }
  }, [router]);

  // Fetch provider's GPS location
  const getLocation = () => {
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          const { latitude, longitude } = position.coords;
          setLenderLocation({ latitude, longitude });
          toast.success("Location acquired successfully!");
        },
        (err) => {
          console.warn("Geolocation fallback:", err.message);
          const defaultLoc = { latitude: 28.6139, longitude: 77.2090 };
          setLenderLocation(defaultLoc);
          toast.info("Using simulated metropolitan coordinates for testing.");
        },
        { enableHighAccuracy: true, timeout: 8000 }
      );
    } else {
      const defaultLoc = { latitude: 28.6139, longitude: 77.2090 };
      setLenderLocation(defaultLoc);
    }
  };

  // Register provider location and cash reserve
  const handleSubmit = async () => {
    if (!lenderLocation || !upiId) {
      toast.error('Please fetch location and provide UPI ID.');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/location', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          latitude: lenderLocation.latitude,
          longitude: lenderLocation.longitude,
          upiId: upiId.replace(/^"(.*)"$/, '$1').trim(),
          isProvider: isLendingActive,
          availableCash: Number(availableCash),
          reliabilityScore: 98,
        }),
      });

      if (!res.ok) throw new Error('Failed to save provider details.');

      toast.success(`Provider registered with ₹${availableCash} cash reserve!`);
      fetchIncomingRequests();
    } catch (err) {
      console.error(err);
      toast.error('Error saving provider location.');
    } finally {
      setLoading(false);
    }
  };

  // Poll for incoming and active ATM requests
  const fetchIncomingRequests = useCallback(async () => {
    try {
      const res = await fetch('/api/atm');
      if (res.ok) {
        const data = await res.json();
        const list = data.requests || [];
        setIncomingRequests(list.filter(r => r.status === 'PENDING'));

        // Check if there is an accepted request assigned to this provider
        const myActive = list.find(
          r => r.provider_upi === upiId && ['ACCEPTED', 'PAYMENT_CONFIRMED'].includes(r.status)
        );
        setActiveRequest(myActive || null);
      }
    } catch (e) {
      console.error('Error fetching ATM requests:', e);
    }
  }, [upiId]);

  // Real-time SSE listener with fallback for incoming ATM orders
  useEffect(() => {
    fetchIncomingRequests();

    let eventSource = null;
    try {
      eventSource = new EventSource(`/api/atm/stream?upiId=${encodeURIComponent(upiId)}`);
      eventSource.onmessage = (event) => {
        try {
          const payload = JSON.parse(event.data);
          if (payload?.type) {
            // Instantly refresh list when a new request is created or status changes
            fetchIncomingRequests();
          }
        } catch (e) {}
      };
    } catch (err) {
      console.warn("Lender SSE fallback:", err);
    }

    const interval = setInterval(fetchIncomingRequests, 15000);
    return () => {
      if (eventSource) eventSource.close();
      clearInterval(interval);
    };
  }, [fetchIncomingRequests, upiId]);

  // Provider accepts a cash request
  const handleAcceptRequest = async (requestId) => {
    try {
      const res = await fetch('/api/atm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'accept',
          requestId,
          providerUpi: upiId,
        }),
      });

      const data = await res.json();
      if (res.ok) {
        toast.success(`Accepted request #${requestId}! Awaiting seeker payment.`);
        setActiveRequest(data.request);
        fetchIncomingRequests();
      } else {
        toast.error(data.message || 'Failed to accept request');
      }
    } catch (e) {
      toast.error('Network error accepting request');
    }
  };

  // Provider rejects a cash request
  const handleRejectRequest = async (requestId) => {
    try {
      const res = await fetch('/api/atm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'reject',
          requestId,
          providerUpi: upiId,
        }),
      });

      if (res.ok) {
        toast.info(`Request #${requestId} rejected.`);
        fetchIncomingRequests();
      }
    } catch (e) {
      toast.error('Error rejecting request');
    }
  };

  // Provider verifies seeker's handover PIN
  const handleVerifyOtp = async () => {
    if (!activeRequest || !handoverOtp) {
      toast.error('Please enter the 4-digit Handover PIN from the seeker.');
      return;
    }

    setVerifyingOtp(true);
    try {
      const res = await fetch('/api/atm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'verify_handover',
          requestId: activeRequest.id,
          otp: handoverOtp,
        }),
      });

      const data = await res.json();
      if (res.ok) {
        toast.success('Cash handover verified! Transaction complete.');
        // Deduct cash reserve
        setAvailableCash(prev => Math.max(0, Number(prev) - Number(activeRequest.amount)).toString());
        setActiveRequest(null);
        setHandoverOtp('');
        fetchIncomingRequests();
      } else {
        toast.error(data.message || 'Invalid PIN. Handover not verified.');
      }
    } catch (e) {
      toast.error('Network error verifying PIN');
    } finally {
      setVerifyingOtp(false);
    }
  };

  return (
    <div style={styles.pageContainer}>
      <NavBar />
      <ToastContainer position="top-right" theme="dark" />

      <div style={styles.contentContainer}>
        {/* Left side: Provider Registration & Inbox */}
        <div style={styles.formContainer}>
          <h2 style={styles.header}>Lender</h2>
          <h2 style={styles.headerSub}>Section</h2>
          <p className="text-gray-400 text-sm mb-4">
            Anytime ATM • Become a P2P Cash Provider & Earn Micro-Fees
          </p>

          <div className="space-y-3 text-left">
            <div>
              <label className="text-gray-400 text-xs font-semibold block mb-1">Provider UPI ID / Handle</label>
              <input
                type="text"
                placeholder="Enter your UPI ID"
                value={upiId}
                onChange={(e) => setUpiId(e.target.value)}
                style={styles.input}
              />
            </div>

            <div>
              <label className="text-gray-400 text-xs font-semibold block mb-1">Available Cash Reserve (₹)</label>
              <input
                type="number"
                placeholder="Cash reserve (e.g. 10000)"
                value={availableCash}
                onChange={(e) => setAvailableCash(e.target.value)}
                style={styles.input}
              />
            </div>

            <div className="flex items-center justify-between p-3 bg-gray-900 border border-gray-700 rounded-lg">
              <div>
                <div className="text-xs font-semibold text-white">Active ATM Provider</div>
                <div className="text-[11px] text-gray-400">Accept nearby cash-out requests</div>
              </div>
              <input
                type="checkbox"
                checked={isLendingActive}
                onChange={(e) => setIsLendingActive(e.target.checked)}
                className="w-5 h-5 accent-emerald-500 rounded cursor-pointer"
              />
            </div>

            {lenderLocation && (
              <div className="bg-gray-900 border border-gray-700 p-2.5 rounded text-xs text-gray-300">
                <div className="flex justify-between items-center">
                  <span>📍 Provider Coords</span>
                  <span className="text-emerald-400 font-mono">
                    {lenderLocation.latitude.toFixed(4)}, {lenderLocation.longitude.toFixed(4)}
                  </span>
                </div>
              </div>
            )}

            <div style={styles.buttonContainer}>
              <button onClick={getLocation} type="button" style={styles.button}>
                Get Location
              </button>
              <button
                onClick={handleSubmit}
                disabled={loading}
                type="button"
                style={{ ...styles.button, backgroundColor: '#059669', color: '#ffffff' }}
              >
                {loading ? 'Registering...' : 'Save & Go Live'}
              </button>
            </div>
          </div>

          {/* Active Handover Panel */}
          {activeRequest && (
            <div className="mt-6 p-4 bg-emerald-950/50 border border-emerald-500/60 rounded-xl text-left shadow-lg">
              <div className="flex justify-between items-center mb-2">
                <span className="text-xs font-bold uppercase tracking-wider text-emerald-400">
                  Active Cash Order #{activeRequest.id}
                </span>
                <span className={`text-xs px-2 py-0.5 rounded font-bold ${
                  activeRequest.status === 'PAYMENT_CONFIRMED'
                    ? 'bg-purple-900 text-purple-200 animate-pulse'
                    : 'bg-yellow-900 text-yellow-300'
                }`}>
                  {activeRequest.status === 'PAYMENT_CONFIRMED' ? '💰 Payment Received' : 'Waiting Seeker Pay'}
                </span>
              </div>

              <div className="text-xs text-gray-300 space-y-1 mb-3">
                <p><strong>Seeker:</strong> {activeRequest.seeker_upi}</p>
                <p><strong>Cash to Handover:</strong> ₹{activeRequest.amount}</p>
                <p><strong>Mode:</strong> {activeRequest.payment_mode}</p>
              </div>

              {activeRequest.status === 'PAYMENT_CONFIRMED' ? (
                <div className="space-y-2.5 bg-black/60 p-3 rounded-lg border border-purple-500/30">
                  <p className="text-xs text-purple-300 font-semibold">
                    Seeker has transferred ₹{activeRequest.amount}! Handover physical cash and ask for their 4-digit PIN.
                  </p>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      maxLength={6}
                      placeholder="Enter Seeker's PIN"
                      value={handoverOtp}
                      onChange={(e) => setHandoverOtp(e.target.value)}
                      className="flex-1 p-2 bg-gray-900 border border-gray-600 rounded text-white text-center font-mono font-bold tracking-widest text-base"
                    />
                    <button
                      onClick={handleVerifyOtp}
                      disabled={verifyingOtp}
                      className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs rounded transition"
                    >
                      {verifyingOtp ? 'Verifying...' : 'Verify & Complete'}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="text-xs text-yellow-300 italic bg-black/40 p-2 rounded">
                  You accepted this request. Waiting for {activeRequest.seeker_upi} to confirm digital payment...
                </div>
              )}
            </div>
          )}

          {/* Incoming Requests Feed */}
          <div className="mt-6 text-left">
            <h3 className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-2">
              Incoming Cash Requests ({incomingRequests.length})
            </h3>

            {incomingRequests.length === 0 ? (
              <div className="p-4 bg-gray-900/60 border border-gray-800 rounded-lg text-center text-xs text-gray-400">
                No pending cash requests right now. When a nearby user requests cash, it will appear here.
              </div>
            ) : (
              <div className="space-y-2.5 max-h-56 overflow-y-auto pr-1">
                {incomingRequests.map((req) => (
                  <div
                    key={req.id}
                    className="p-3 bg-gray-900 border border-gray-700 rounded-lg text-xs space-y-2 hover:border-gray-600 transition"
                  >
                    <div className="flex justify-between items-center">
                      <span className="font-bold text-white">Seeker: {req.seeker_upi}</span>
                      <span className="font-mono text-emerald-400 font-bold">₹{req.amount}</span>
                    </div>
                    <div className="text-[11px] text-gray-400">
                      Payment Mode: {req.payment_mode || 'UPI'} • Request #{req.id}
                    </div>
                    <div className="flex gap-2 pt-1">
                      <button
                        onClick={() => handleAcceptRequest(req.id)}
                        className="flex-1 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded text-xs transition"
                      >
                        Accept Request
                      </button>
                      <button
                        onClick={() => handleRejectRequest(req.id)}
                        className="px-3 py-1.5 bg-gray-800 hover:bg-gray-700 text-gray-400 rounded text-xs transition"
                      >
                        Decline
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Vertical Divider */}
        <div className="hidden lg:block w-px bg-gray-700 mx-4" style={{ height: '70vh', margin: 'auto 0' }}></div>

        {/* Right side: Map */}
        <div style={styles.mapContainer}>
          <div className="flex justify-between items-center mb-2 px-2 text-xs text-gray-400">
            <span>🗺️ Provider Coverage Radar</span>
            <span className="text-emerald-400">Reserve: ₹{availableCash}</span>
          </div>

          <div className="h-[520px] w-full rounded-xl overflow-hidden border border-gray-700 shadow-2xl">
            <MapComponent
              userLocation={lenderLocation}
              providers={incomingRequests.map(r => ({
                upi_id: r.seeker_upi,
                latitude: r.seeker_lat,
                longitude: r.seeker_lng,
                available_cash: r.amount,
                reliability_score: 100,
              }))}
            />
          </div>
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

export default LenderPage;
