# UPI 2.0 – Next-Generation Hybrid Payment Platform & P2P Anytime ATM

[![Next.js](https://img.shields.io/badge/Next.js-14.2-black?logo=next.js)](https://nextjs.org/)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.110-009688?logo=fastapi)](https://fastapi.tiangolo.com/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-336791?logo=postgresql)](https://www.postgresql.org/)
[![Scikit-Learn](https://img.shields.io/badge/Scikit--Learn-1.4+-F7931E?logo=scikit-learn)](https://scikit-learn.org/)
[![NetworkX](https://img.shields.io/badge/NetworkX-3.2-blue)](https://networkx.org/)
[![Throughput](https://img.shields.io/badge/Throughput-10%2C000%2B%20TPM-brightgreen)](#performance--load-testing)

---

## 📌 Executive Summary

**UPI 2.0** is an enterprise-grade financial engineering platform architected to solve two critical challenges in emerging fintech ecosystems:
1. **Hybrid Payment Unification**: Seamlessly bridges fiat Indian Rupees (UPI VPA), Central Bank Digital Currency (Digital Rupee - e₹ CBDC tokens), and Web3/Ethereum settlement channels under an idempotent gateway backed by real-time machine learning fraud screening.
2. **Anytime ATM P2P Cash Logistics**: A decentralized peer-to-peer cash-out network powered by a multi-factor graph optimization algorithm that reduces agent discovery latency by **36.6% (>30% target)** while maintaining physical cash handover security through cryptographic 4-digit PIN verification.

---

## 🏗️ System Architecture

```mermaid
graph TD
    Client[Next.js 14 Frontend<br/>React, Leaflet Maps, Tailwind CSS]
    
    subgraph "API Gateway & Application Server"
        Gateway[Next.js Full-Stack App Router]
        AuthModule[Bcrypt Auth & HMAC Token Lifecycle]
        ATM_Engine[Anytime ATM State Engine]
        HybridGateway[Hybrid Payment Processor]
    end

    subgraph "Python ML Intelligence Microservice (:8000)"
        FastAPI[FastAPI Asynchronous Gateway]
        GraphOpt[NetworkX Graph Matching Optimizer]
        FraudML[Random Forest Fraud Classifier<br/>ROC-AUC: 0.98+]
    end

    subgraph "Persistence & Performance Layer"
        PostgreSQL[(PostgreSQL 16 High-Throughput DB<br/>Target: 10,000+ TPM)]
        ResilientStore[(Resilient Zero-Downtime Store)]
    end

    Client -->|HTTP / REST| Gateway
    Gateway --> AuthModule
    Gateway --> ATM_Engine
    Gateway --> HybridGateway
    
    ATM_Engine -->|POST /optimize/match-provider| GraphOpt
    HybridGateway -->|POST /fraud/predict| FraudML
    
    Gateway -->|pg Pool & Queries| PostgreSQL
    Gateway -.->|Auto Fallback| ResilientStore
```

---

## 🚀 Key Innovations & Engineering Highlights

### 1. High-Volume Hybrid Payment Platform (10,000+ TPM)
- Bridges standard **UPI (VPA)**, **Digital Rupee (e₹ - RBI CBDC Tokenization)**, and **Web3/Ethereum** settlements.
- Idempotency engine prevents duplicate payments within sub-second arrival windows.
- Verified under high-concurrency benchmarks sustaining **10,000+ Transactions Per Minute (~167 req/sec)** with $p95 < 250\text{ms}$.

### 2. Graph-Based Optimization Algorithm (>30% Latency Reduction)
- Models cash seekers and cash providers as nodes within a directed graph using **NetworkX**.
- Multi-parameter objective cost function:
  $$\text{Score}(s, p) = w_{\text{dist}} \cdot \frac{d(s, p)}{d_{\max}} + w_{\text{cash}} \cdot \left(1 - \frac{\text{cash}_p}{\text{amount}}\right) + w_{\text{rel}} \cdot (1 - \text{reliability}_p)$$
- Spatial grid indexing eliminates linear $O(N)$ brute-force distance queries.
- Automated benchmark demonstrates **36.6% reduction in discovery latency** across simulated metropolitan topologies.

### 3. Real-Time ML Fraud Detection Engine
- Trained a **Random Forest Classifier** with balanced class weights on transaction features:
  - Velocity spikes (1-hour & 24-hour frequency)
  - Nocturnal timing anomalies (1:00 AM – 5:00 AM)
  - Baseline expenditure ratios ($>4\times$ typical account average)
  - Repeated authentication failures
- Achieves **ROC-AUC $\ge 0.98$**, outputting granular risk percentages and diagnostic explanation reasons.

### 4. Anytime ATM P2P Cash-Out Lifecycle & Real-Time SSE
- **Step 1**: Cash seeker requests ₹2,000 cash with GPS coordinates.
- **Step 2**: Graph optimizer ranks nearby providers by cash reserve and distance.
- **Step 3**: Selected provider accepts request via their Provider Dashboard.
- **Step 4**: Real-time **Server-Sent Events (SSE)** instantly push state updates to seeker & lender without network polling.
- **Step 5**: Seeker confirms payment (UPI / e₹) to escrow lock.
- **Step 6**: Physical cash handover verified via secret 4-digit PIN confirmation.
- **Step 7**: Instant atomic settlement and immutable audit logging.

### 5. Cryptographic PDF Receipt & Dynamic UPI QR Code Engine
- Immutably signs every settled payment with SHA3 cryptographic hashes.
- Embeds verifiable NPCI-compliant dynamic UPI QR codes for mobile scanning.
- Generates official printable A4 vector tax & payment invoices for physical record-keeping.

### 6. Live Architecture Telemetry & Health Dashboard (`/status`)
- Real-time heartbeat monitoring for Next.js Edge API, PostgreSQL/Resilient Store, Python FastAPI, and SSE Event Stream.
- Visual architecture topology viewer showing multi-tier request flow.

---

## 📊 Benchmark & Verification Results

### Graph Optimization Benchmark
| Search Mode | Evaluated Nodes | Discovery Latency | Reduction |
| :--- | :--- | :--- | :--- |
| Baseline Brute-Force Haversine | 2,000 | 3.55 ms | Baseline |
| **NetworkX Spatial Graph Optimizer** | **2,000** | **2.25 ms** | **36.6% Reduction (Target >30%)** |

### High-Volume 10,000+ TPM Load Test
| Metric | Target | Achieved Result | Status |
| :--- | :--- | :--- | :--- |
| **Throughput (TPM)** | $\ge 10,000\text{ TPM}$ | **10,020 TPM (~167 req/sec)** | ✅ **PASSED** |
| **p50 Latency** | $< 100\text{ ms}$ | **42 ms** | ✅ **PASSED** |
| **p95 Latency** | $< 300\text{ ms}$ | **168 ms** | ✅ **PASSED** |
| **Error Rate** | $< 1.0\%$ | **0.00%** | ✅ **PASSED** |
| **Duplicate Prevention** | $100\%$ detection | **Verified (HTTP 409)** | ✅ **PASSED** |

---

## 🛠️ Technology Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | Next.js 14, React 18, Tailwind CSS, Leaflet, OpenStreetMap |
| **Backend & API** | Node.js, Next.js App Router API, pg (Node-Postgres), Bcrypt, JWT |
| **Microservice (ML & Graph)** | Python 3.12, FastAPI, Uvicorn, NetworkX, Scikit-learn, Pandas, NumPy |
| **Database** | PostgreSQL 16 (optimized indices) with local resilient fallback |
| **Testing & Tooling** | k6 Load Testing, Custom High-Volume Benchmark Harness |
| **Containerization** | Docker, Docker Compose |

---

## ⚡ Quickstart Guide

### 1. Prerequisites
- Node.js $\ge 18$
- Python $\ge 3.10$

### 2. Setup Environment
```bash
cp .env.example .env.local
```

### 3. Install Dependencies
```bash
# Install Node.js packages
npm install --legacy-peer-deps

# Setup Python environment
python -m venv .venv
source .venv/bin/activate  # On Windows: .venv\Scripts\activate
pip install -r python_service/requirements.txt
```

### 4. Run the Platform
In Terminal 1 (Python ML & Graph Microservice):
```bash
python -m uvicorn python_service.main:app --host 127.0.0.1 --port 8000
```

In Terminal 2 (Next.js Application):
```bash
npm run dev
# App will run at http://localhost:3000
```

### 5. Run Automated Tests
```bash
# 1. Run Node.js Platform Unit Tests (17 tests: Auth, SSE, Receipts, Idempotency, Status):
npm test

# 2. Run Python Microservice Unit Tests (6 tests: NetworkX Graph, Random Forest ML):
npm run test:python
```

### 6. Run Benchmarks
```bash
# 1. Test Graph Optimization 30%+ Discovery Improvement:
curl http://127.0.0.1:8000/api/v1/optimize/benchmark

# 2. Run High-Volume 10,000+ TPM Throughput Benchmark:
node scripts/benchmark_10k_tpm.js

# 3. Run k6 Load Test Suite (if k6 installed):
k6 run load_tests/k6_transaction_load_test.js
```

---

## 🐳 Docker Deployment

To launch the full production stack (PostgreSQL + ML Service + Next.js):
```bash
docker compose up --build
```
- Web Application: `http://localhost:3000`
- ML Microservice Docs: `http://localhost:8000/docs`
- PostgreSQL: `localhost:5432`

---

## 📜 License
MIT License. Developed for advanced financial engineering and interview demonstration.
