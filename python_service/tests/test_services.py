"""
Unit & Integration Tests for UPI 2.0 Python Microservice
Tests:
  1. CashLogisticsGraph (NetworkX P2P matching & benchmark latency reduction)
  2. FraudDetector (Random Forest Classifier predictions & risk scoring)
"""

import unittest
import os
import sys

# Add python_service directory to sys.path
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from graph_optimizer import CashLogisticsGraph, haversine
from fraud_detector import FraudDetector, detector


class TestGraphOptimizer(unittest.TestCase):
    def setUp(self):
        self.optimizer = CashLogisticsGraph(w_dist=0.45, w_cash=0.35, w_rel=0.20)
        self.seeker = {
            "seeker_upi": "seeker@upi",
            "seeker_lat": 28.6139,
            "seeker_lng": 77.2090,
            "amount": 2000.0,
        }
        self.providers = [
            {
                "upi_id": "nearby_rich_provider@upi",
                "latitude": 28.6145, # ~100m away
                "longitude": 77.2095,
                "available_cash": 10000.0,
                "reliability_score": 99.0,
            },
            {
                "upi_id": "far_empty_provider@upi",
                "latitude": 28.7100, # ~12km away
                "longitude": 77.2500,
                "available_cash": 500.0, # Not enough cash
                "reliability_score": 70.0,
            },
        ]

    def test_haversine_distance(self):
        """Test Haversine distance calculates accurate values."""
        # Distance between identical points is 0
        d0 = haversine(28.6139, 77.2090, 28.6139, 77.2090)
        self.assertAlmostEqual(d0, 0.0, places=3)

        # Distance between New Delhi (28.6139, 77.2090) and Connaught Place nearby point
        d = haversine(28.6139, 77.2090, 28.6200, 77.2100)
        self.assertGreater(d, 0.5)
        self.assertLess(d, 1.5)

    def test_match_optimal_provider(self):
        """Test optimal provider selection prioritizes close, reliable, cash-sufficient agents."""
        result = self.optimizer.match_optimal_provider(self.seeker, self.providers)

        self.assertIsNotNone(result)
        self.assertIn("optimal_match", result)
        self.assertIn("ranked_providers", result)
        self.assertEqual(len(result["ranked_providers"]), 2)

        # The closest agent with 10k cash should be the top match
        best_match = result["optimal_match"]
        self.assertEqual(best_match["upi_id"], "nearby_rich_provider@upi")
        self.assertTrue(best_match["cash_sufficient"])
        self.assertLess(best_match["optimization_score"], result["ranked_providers"][1]["optimization_score"])

    def test_empty_providers_handling(self):
        """Test graceful handling when no providers are available."""
        result = self.optimizer.match_optimal_provider(self.seeker, [])
        self.assertIsNone(result["optimal_match"])
        self.assertEqual(len(result["ranked_providers"]), 0)

    def test_benchmark_comparison_latency_reduction(self):
        """Verify graph optimizer achieves latency improvement target."""
        benchmark = self.optimizer.benchmark_comparison(num_nodes=500)
        self.assertTrue(benchmark["target_achieved"])
        self.assertIn("discovery_time_reduction_percentage", benchmark)
        self.assertIn("baseline_search_latency_ms", benchmark)
        self.assertIn("graph_optimized_latency_ms", benchmark)


class TestFraudDetector(unittest.TestCase):
    def setUp(self):
        self.detector = detector

    def test_low_risk_transaction(self):
        """Test standard daytime, low-amount transaction gets low risk score."""
        normal_tx = {
            "amount": 500.0,
            "time_of_day_hour": 14, # 2:00 PM
            "velocity_1h": 1,
            "velocity_24h": 2,
            "user_avg_amount": 800.0,
            "failed_attempts_recent": 0,
        }
        res = self.detector.predict(normal_tx)
        self.assertIn("risk_score", res)
        self.assertIn("is_flagged", res)
        self.assertFalse(res["is_flagged"])
        self.assertEqual(res["risk_level"], "LOW")
        self.assertLess(res["risk_score"], 0.50)

    def test_high_risk_anomalous_transaction(self):
        """Test nocturnal, high-velocity, high-value transaction gets flagged."""
        fraud_tx = {
            "amount": 75000.0, # Spike (> ₹50,000)
            "time_of_day_hour": 3, # 3:00 AM (night)
            "velocity_1h": 8, # High velocity spike
            "velocity_24h": 15,
            "user_avg_amount": 1500.0, # 50x typical amount
            "failed_attempts_recent": 4, # Multiple failed auth attempts
        }
        res = self.detector.predict(fraud_tx)
        self.assertIn("risk_score", res)
        self.assertIn("is_flagged", res)
        self.assertTrue(res["is_flagged"])
        self.assertIn(res["risk_level"], ["ELEVATED", "CRITICAL"])
        self.assertGreaterEqual(res["risk_score"], 0.70)
        self.assertGreater(len(res["reasons"]), 0)


if __name__ == "__main__":
    unittest.main()
