"use client";
import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation"; // Corrected import
import Link from "next/link";
import { toast } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";
import { verifyToken, verifyTokenLogin } from "@/lib/jwt";
import DefaultLayout from "@/components/DefaultLayout";


function useLocalStorage(key, initialValue) {
  const [storedValue, setStoredValue] = useState(() => {
    try {
      if (typeof window === "undefined") return initialValue;
      const item = window.localStorage.getItem(key) || null;
      return item ? JSON.parse(item) : initialValue;
    } catch (error) {
      return initialValue;
    }
  });

  const setValue = (value) => {
    try {
      const valueToStore =
        value instanceof Function ? value(storedValue) : value;
      setStoredValue(valueToStore);
      if (typeof window !== "undefined") {
        window.localStorage.setItem(key, JSON.stringify(valueToStore));
      }
    } catch (error) {
      console.log(error);
    }
  };

  return [storedValue, setValue];
}

const Profile = () => {
  const [username, setUsername] = useState("");
  const [wallets, setWallets] = useState([]);
  const [defaultWallet, setDefaultWallet] = useState("");
  const [addMoreWallets, setAddMoreWallets] = useState(false);
  const [bankForm, setBankForm] = useState({ accountNumber: "", ifsc: "", bankName: "", holderName: "" });
  const [bankStatus, setBankStatus] = useState({ loading: false, error: "", success: "" });

  const handleLinkBank = async (e) => {
    e.preventDefault();
    setBankStatus({ loading: true, error: "", success: "" });
    try {
      const storedUser = localStorage.getItem("username") || localStorage.getItem("user") || "";
      const cleanUser = storedUser.replace(/^"(.*)"$/, "$1").trim() || "demo_user";
      const res = await fetch("/api/bank-accounts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: cleanUser, ...bankForm }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBankStatus({ loading: false, error: data.error || "Failed to link bank account", success: "" });
        return;
      }
      setWallets(data.wallets || []);
      localStorage.setItem("wallet", JSON.stringify(data.wallets || []));
      setBankForm({ accountNumber: "", ifsc: "", bankName: "", holderName: "" });
      setBankStatus({ loading: false, error: "", success: "Bank account linked & verified!" });
    } catch (err) {
      setBankStatus({ loading: false, error: err.message || "Network error", success: "" });
    }
  };
  const [hoveredIndex, setHoveredIndex] = useState(null); // Added state for hovered index
  const [def, setDef] = useLocalStorage("default_wallet", "");
  const [defC, setDefC] = useLocalStorage("default_chain", "");
  const router = useRouter();

  // Fetch token and username from localStorage, and validate token
  useEffect(() => {
    const token = localStorage.getItem("token");
    const storedUsername = localStorage.getItem("username");

    if (!token) {
      toast.error("You must be logged in to access this page.");
      router.push("/login"); // Added redirect to login page
      return;
    }

    const user =
      verifyToken(token, storedUsername) || verifyTokenLogin(token, storedUsername);
    if (user) {
      setUsername(storedUsername.replace(/^"(.*)"$/, "$1").trim());
    } else {
      toast.error("Invalid token. Please log in again.");
      router.push("/login"); // Added redirect to login page
    }
  }, [router]);

  // Fetch wallets from localStorage
  useEffect(() => {
    try {
      const storedWallets = JSON.parse(localStorage.getItem("wallet")) || [];
      setWallets(storedWallets);
    } catch (error) {
      console.error("Error parsing JSON from localStorage:", error);
      setWallets([]); // Fallback to empty array
    }
  }, []);

  // Handle wallet integration with MetaMask
  const handleWalletIntegration = async () => {
    if (typeof window.ethereum !== "undefined") {
      try {
        const accounts = await window.ethereum.request({
          method: "eth_requestAccounts",
        });
        const chainId = await window.ethereum.request({
          method: "eth_chainId",
        });

        const walletExists = wallets.some(
          (wallet) => wallet.account === accounts[0]
        );

        if (!walletExists) {
          const newWallets = [...wallets, { account: accounts[0], chainId }];
          setWallets(newWallets);
          setAddMoreWallets(true);
          localStorage.setItem("wallet", JSON.stringify(newWallets));
          toast.success("Wallet successfully added!");
        } else {
          toast.info("This wallet is already added.");
        }
      } catch (error) {
        console.error("Metamask connection failed:", error);
        toast.error("Failed to connect with MetaMask.");
      }
    } else {
      toast.error("MetaMask not installed.");
    }
  };

  // Handle the selection of default wallet and send it to the backend
  const handleSetDefault = async () => {
    try {
      const response = await fetch("/api/setdefault", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          username,
          defaultWallet,
        }),
      });

      const data = await response.json();
      if (response.ok) {
        setDef(defaultWallet);
        toast.success("Default wallet set successfully!");
      } else {
        toast.error(data.message || "Error setting default wallet");
      }
    } catch (error) {
      toast.error("Error setting default wallet");
      console.error("Error setting default wallet:", error);
    }
  };

  return (
    <DefaultLayout>
      <div style={{ backgroundColor: "black" }}>
      <div className="container mx-auto p-6 sm:p-8 md:p-10 lg:p-12" >
        <div className="max-w-xl mx-auto bg-black border border-gray-300 rounded-lg shadow-lg p-6 sm:p-8 " style={styles.container}>
        <h2 style={styles.header}>
            Dashboard
          </h2>
          {username ? (
            <>
              <div className="mb-6 text-center">
                <p className="text-lg text-gray-400">Welcome back, {username}!</p>
                <p className="text-lg text-gray-400">
                  Your UPI ID: {username}@IND
                </p>
              </div>
              {wallets.length > 0 ? (
                <div className="mt-4">
                  <h4 className="text-lg text-gray-800 mb-2">
                    Your Wallets
                  </h4>
                  <select
                    value={defaultWallet}
                    onChange={(e) => setDefaultWallet(e.target.value)}
                    className="w-full p-2 border border-gray-300 rounded-md"
                  >
                    <option value="">--Select Default Wallet--</option>
                    {wallets.map((wallet, index) => (
                      <option key={index} value={wallet.account}>
                        {wallet.account} (Chain ID: {wallet.chainId})
                      </option>
                    ))}
                  </select>
                  <button
                    onClick={handleSetDefault}
                    className="mt-4 w-full bg-[#2c2c2c] text-white px-4 py-2 rounded-md hover:bg-[#0d1b2a]"
                  >
                    Set Default Wallet
                  </button>
                  <button
                    onClick={handleWalletIntegration}
                    className="mt-4 w-full bg-[#2c2c2c] text-white px-4 py-2 rounded-md hover:bg-[#0d1b2a]"
                  >
                    Add Wallet
                  </button>
                </div>
              ) : (
                <>
                  <p className="text-lg text-gray-700">No wallets found.</p>
                  <button
                    onClick={handleWalletIntegration}
                    className="mt-4 w-full bg-green-500 text-white px-4 py-2 rounded-md hover:bg-[#0d1b2a]"
                  >
                    Add Wallet
                  </button>
                </>
              )}
            </>
          ) : (
            <p className="text-lg text-gray-700 text-center">Loading...</p>
          )}
        </div>
      </div>

      {/* Link Real Bank Account Section */}
      <div className="max-w-xl mx-auto mt-6 p-6 bg-white rounded-lg shadow border border-gray-200">
        <h3 className="text-lg font-semibold text-gray-800 mb-3">Link Bank Account (Account No. + IFSC)</h3>
        <form onSubmit={handleLinkBank} className="space-y-3">
          <input
            type="text"
            placeholder="Account Number (9-18 digits)"
            value={bankForm.accountNumber}
            onChange={(e) => setBankForm({ ...bankForm, accountNumber: e.target.value })}
            required
            className="w-full px-3 py-2 border rounded-md text-sm"
          />
          <input
            type="text"
            placeholder="IFSC Code (e.g. HDFC0001234)"
            value={bankForm.ifsc}
            onChange={(e) => setBankForm({ ...bankForm, ifsc: e.target.value.toUpperCase() })}
            required
            className="w-full px-3 py-2 border rounded-md text-sm uppercase"
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              placeholder="Bank Name (optional)"
              value={bankForm.bankName}
              onChange={(e) => setBankForm({ ...bankForm, bankName: e.target.value })}
              className="w-full px-3 py-2 border rounded-md text-sm"
            />
            <input
              type="text"
              placeholder="Account Holder Name (optional)"
              value={bankForm.holderName}
              onChange={(e) => setBankForm({ ...bankForm, holderName: e.target.value })}
              className="w-full px-3 py-2 border rounded-md text-sm"
            />
          </div>
          {bankStatus.error && <p className="text-sm text-red-600">{bankStatus.error}</p>}
          {bankStatus.success && <p className="text-sm text-green-600">{bankStatus.success}</p>}
          <button
            type="submit"
            disabled={bankStatus.loading}
            className="w-full bg-[#2c2c2c] text-white px-4 py-2 rounded-md hover:bg-[#0d1b2a] disabled:opacity-50"
          >
            {bankStatus.loading ? "Verifying..." : "Link & Verify Bank Account"}
          </button>
        </form>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 p-6 mt-6 border-t  border-gray-300"  >
        {[
          
          {
            title: "Pay Money",
            description: "Pay Money from your account",
            gifSrc: "/images/bunny.gif",
            link: "/pay"
          },
          {
            title: "Receive money",
            description: "Receive money from other users",
            gifSrc: "/images/receive.gif",
            link: "/receiver"
          },
          {
            title: "Exchange with Cash",
            description: "Get cash and pay online later",
            gifSrc: "/images/cash.gif",
            link: "/lender"
          },
          {
            title: "History",
            description: "Details of your past transactions",
            gifSrc: "/images/history.gif",
            link: "/history"
          }
          
        ].map((box, index) => (
          <Link
            key={index}
            href={box.link}
            className="block cursor-pointer focus:outline-none"
          >
            <div 
              className={`flex items-center justify-between p-6 sm:p-8 md:p-10 lg:p-12 border border-gray-300 rounded-lg bg-[#0d1b2a] shadow-md transition-shadow duration-300 ${hoveredIndex === index ? 'shadow-lg' : ''}`} 
              onMouseEnter={() => setHoveredIndex(index)} 
              onMouseLeave={() => setHoveredIndex(null)}
              style={hoveredIndex === index ? styles.glowEffect : {}}
            >
              <div className="flex flex-col text-left flex-grow">
                <h2 className="text-2xl font-semibold mb-6 text-white">{box.title}</h2>
                <p className="text-lg text-gray-700">{box.description}</p>
              </div>
              <div className="gif-container relative w-24 h-24 ml-4"> {/* Increased size */}
                <img 
                  src={box.gifSrc} 
                  alt="GIF" 
                  // alt="Static Image" 
                  className={`gif  absolute grayscale top-0 left-0 w-full h-full ${hoveredIndex === index ? 'opacity-0' : 'opacity-100'}`} 
                />
                <img 
                  src={box.gifSrc} 
                  alt="GIF" 
                  className={`gif absolute  top-0 left-0 w-full h-full ${hoveredIndex === index ? 'opacity-100' : 'opacity-0'}`} 
                />
              </div>
            </div>
          </Link>
        ))}
      </div>
      </div>
    </DefaultLayout>
  );
};

export default Profile;

const styles = {
  header: {
    color: 'white',
    fontSize: '4rem',
    fontWeight: 'bold',
    textAlign: 'center',
    background: "linear-gradient(to bottom, #8c8c8c, #000000)",
    WebkitBackgroundClip: "text",
    color: "transparent",
    // marginLeft: '0%',
  },
  container:{
    boxShadow: '0 4px 15px rgba(255, 255, 255, 0.9)',
  },
  glowEffect: {
    boxShadow: '0 4px 15px rgba(255, 255, 255, 0.9)', /* Blue glow */
  },
  
};