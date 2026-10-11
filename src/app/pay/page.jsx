"use client";
import React from 'react';
import ConnectWallet from '../../components/ConnectWallet.js'; 
import useRequireAuth from '@/hooks/useRequireAuth';

const App = () => {
  const { isAuthenticated, loading } = useRequireAuth();

  if (loading) {
    return (
      <div className="bg-black min-h-screen flex items-center justify-center text-white">
        <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-blue-500 mb-3"></div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return null;
  }

  return (
    <div className="bg-black min-h-screen">
      <ConnectWallet />
    </div>
  );
};

export default App;