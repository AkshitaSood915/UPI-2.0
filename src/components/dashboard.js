import Profile from "@/app/profile/page";
import DefaultLayout from "@/components/DefaultLayout";
import React from "react";

export const metadata = {
  title: "Dashboard | UPI 2.0 - Hybrid Payment & Anytime ATM",
  description: "Next-Generation Hybrid Payment Platform and P2P Anytime ATM Logistics Dashboard",
};

export default function Dashboard() {
  return (
    <>
      <Profile />
    </>
  );
}
