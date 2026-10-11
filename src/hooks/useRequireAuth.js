"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "react-toastify";

/**
 * Custom hook to guard protected routes against unauthenticated access.
 * Checks for token in localStorage and gracefully redirects to /login.
 */
export default function useRequireAuth() {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [loading, setLoading] = useState(true);
  const router = useRouter();

  useEffect(() => {
    if (typeof window === "undefined") return;

    const token = localStorage.getItem("token");
    if (token) {
      setIsAuthenticated(true);
      setLoading(false);
    } else {
      setIsAuthenticated(false);
      setLoading(false);
      toast.info("Please log in to access this page.", {
        toastId: "auth-guard-redirect",
      });
      router.push("/login");
    }
  }, [router]);

  return { isAuthenticated, loading };
}
