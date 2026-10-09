"""
UPI 2.0 Real-Time ML Fraud Detection Engine
Module: fraud_detector.py
Uses scikit-learn RandomForestClassifier and Pandas
Generates training dataset, trains model, and serves real-time fraud risk predictions.
"""

import os
import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestClassifier
from sklearn.model_selection import train_test_split
from sklearn.metrics import classification_report, roc_auc_score

MODEL_PATH = os.path.join(os.path.dirname(__file__), "fraud_model.joblib")

class FraudDetector:
    def __init__(self):
        self.model = None
        self.feature_columns = [
            "amount",
            "time_of_day_hour",
            "velocity_1h",
            "velocity_24h",
            "ratio_to_avg_amount",
            "is_night_time",
            "is_large_amount",
            "failed_attempts_recent",
        ]
        self.load_or_train()

    def generate_synthetic_dataset(self, n_samples=10000):
        """Generate realistic synthetic banking/UPI dataset with normal and fraudulent patterns."""
        np.random.seed(42)

        # 95% legitimate, 5% fraudulent distribution
        n_fraud = int(n_samples * 0.05)
        n_legit = n_samples - n_fraud

        # Legitimate transactions
        legit_amount = np.random.exponential(scale=1500, size=n_legit) + 50
        p_legit_raw = np.array([
            0.01, 0.01, 0.01, 0.01, 0.01, 0.02, # 00:00 - 05:00 (low)
            0.04, 0.06, 0.08, 0.08, 0.07, 0.07, # 06:00 - 11:00 (mid)
            0.08, 0.08, 0.07, 0.06, 0.06, 0.07, # 12:00 - 17:00 (mid)
            0.08, 0.07, 0.05, 0.04, 0.03, 0.02  # 18:00 - 23:00
        ])
        p_legit = p_legit_raw / p_legit_raw.sum()
        legit_hour = np.random.choice(range(24), size=n_legit, p=p_legit)
        legit_v1h = np.random.poisson(lam=0.5, size=n_legit)
        legit_v24h = legit_v1h + np.random.poisson(lam=2.5, size=n_legit)
        legit_ratio = np.random.normal(loc=1.0, scale=0.35, size=n_legit)
        legit_ratio = np.clip(legit_ratio, 0.1, 3.0)
        legit_failed = np.random.choice([0, 1], size=n_legit, p=[0.97, 0.03])
        legit_labels = np.zeros(n_legit, dtype=int)

        # Fraudulent transactions (spikes, high velocity, night hours, repeated failures)
        fraud_amount = np.random.uniform(20000, 100000, size=n_fraud)
        p_fraud_raw = np.array([
            0.12, 0.14, 0.15, 0.12, 0.08, 0.04, # high nocturnal activity
            0.02, 0.02, 0.02, 0.02, 0.02, 0.02,
            0.02, 0.02, 0.02, 0.02, 0.02, 0.03,
            0.03, 0.03, 0.02, 0.02, 0.03, 0.04
        ])
        p_fraud = p_fraud_raw / p_fraud_raw.sum()
        fraud_hour = np.random.choice(range(24), size=n_fraud, p=p_fraud)
        fraud_v1h = np.random.poisson(lam=4.8, size=n_fraud) + 2
        fraud_v24h = fraud_v1h + np.random.poisson(lam=8.0, size=n_fraud)
        fraud_ratio = np.random.uniform(3.5, 12.0, size=n_fraud)
        fraud_failed = np.random.choice([0, 1, 2, 3], size=n_fraud, p=[0.2, 0.3, 0.3, 0.2])
        fraud_labels = np.ones(n_fraud, dtype=int)

        # Combine
        amount = np.concatenate([legit_amount, fraud_amount])
        hour = np.concatenate([legit_hour, fraud_hour])
        v1h = np.concatenate([legit_v1h, fraud_v1h])
        v24h = np.concatenate([legit_v24h, fraud_v24h])
        ratio = np.concatenate([legit_ratio, fraud_ratio])
        failed = np.concatenate([legit_failed, fraud_failed])
        labels = np.concatenate([legit_labels, fraud_labels])

        is_night = ((hour >= 1) & (hour <= 5)).astype(int)
        is_large = (amount >= 25000).astype(int)

        df = pd.DataFrame({
            "amount": amount,
            "time_of_day_hour": hour,
            "velocity_1h": v1h,
            "velocity_24h": v24h,
            "ratio_to_avg_amount": ratio,
            "is_night_time": is_night,
            "is_large_amount": is_large,
            "failed_attempts_recent": failed,
            "is_fraud": labels,
        })
        return df

    def train(self):
        """Train Random Forest Classifier on dataset and save artifact."""
        print("[ML Engine] Generating synthetic banking transaction dataset...")
        df = self.generate_synthetic_dataset(n_samples=12000)

        X = df[self.feature_columns]
        y = df["is_fraud"]

        X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.2, random_state=42, stratify=y)

        print("[ML Engine] Training Random Forest model with 100 estimators...")
        rf = RandomForestClassifier(
            n_estimators=100,
            max_depth=12,
            class_weight="balanced",
            random_state=42,
            n_jobs=-1,
        )
        rf.fit(X_train, y_train)

        # Evaluate
        y_prob = rf.predict_proba(X_test)[:, 1]
        y_pred = (y_prob >= 0.5).astype(int)
        roc = roc_auc_score(y_test, y_prob)
        print(f"[ML Engine] Model trained successfully! ROC-AUC: {roc:.4f}")

        # Save model
        joblib.dump(rf, MODEL_PATH)
        self.model = rf
        return {"roc_auc": round(roc, 4), "samples": len(df)}

    def load_or_train(self):
        """Load trained model from disk or train fresh if not found."""
        if os.path.exists(MODEL_PATH):
            try:
                self.model = joblib.load(MODEL_PATH)
                print(f"[ML Engine] Loaded existing model from {MODEL_PATH}")
                return
            except Exception as e:
                print(f"[ML Engine] Error loading model: {e}. Retraining...")
        self.train()

    def predict(self, tx_data):
        """
        Evaluate real-time transaction features.
        Returns: { risk_score, is_flagged, risk_level, reasons }
        """
        if self.model is None:
            self.load_or_train()

        amount = float(tx_data.get("amount", 2000))
        hour = int(tx_data.get("time_of_day_hour", 14))
        v1h = int(tx_data.get("velocity_1h", 1))
        v24h = int(tx_data.get("velocity_24h", v1h + 2))
        avg_amt = float(tx_data.get("user_avg_amount", 2500))
        ratio = amount / max(100.0, avg_amt)
        failed = int(tx_data.get("failed_attempts_recent", 0))

        is_night = 1 if (1 <= hour <= 5) else 0
        is_large = 1 if (amount >= 25000) else 0

        features = pd.DataFrame([{
            "amount": amount,
            "time_of_day_hour": hour,
            "velocity_1h": v1h,
            "velocity_24h": v24h,
            "ratio_to_avg_amount": ratio,
            "is_night_time": is_night,
            "is_large_amount": is_large,
            "failed_attempts_recent": failed,
        }])[self.feature_columns]

        prob = float(self.model.predict_proba(features)[0][1])
        risk_score = round(prob, 4)

        # Classify risk level
        if risk_score >= 0.70:
            risk_level = "CRITICAL"
            is_flagged = True
        elif risk_score >= 0.40:
            risk_level = "MODERATE"
            is_flagged = False
        else:
            risk_level = "LOW"
            is_flagged = False

        # Diagnostic reasons
        reasons = []
        if is_large:
            reasons.append(f"High transaction amount (₹{amount:,.0f} exceeds ₹25,000 threshold)")
        if v1h >= 4:
            reasons.append(f"High velocity ({v1h} transactions in the last hour)")
        if is_night:
            reasons.append(f"Unusual execution time ({hour:02d}:00 nocturnal activity)")
        if ratio > 4.0:
            reasons.append(f"Transaction is {ratio:.1f}x higher than user's 30-day baseline")
        if failed > 1:
            reasons.append(f"Multiple ({failed}) recent authentication failures")

        if not reasons:
            reasons.append("Standard legitimate transaction profile verified")

        return {
            "risk_score": risk_score,
            "is_flagged": is_flagged,
            "risk_level": risk_level,
            "reasons": reasons,
            "features_analyzed": {
                "amount": amount,
                "velocity_1h": v1h,
                "hour": hour,
                "ratio": round(ratio, 2),
            },
        }

# Global instance
detector = FraudDetector()
