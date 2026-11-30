# VyapaarMitra (व्यापारमित्र)

[![Next.js 15](https://img.shields.io/badge/Next.js-15-black?logo=next.js)](https://nextjs.org/)
[![NestJS](https://img.shields.io/badge/NestJS-10-E0234E?logo=nestjs)](https://nestjs.com/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-17-336791?logo=postgresql)](https://www.postgresql.org/)
[![Turborepo](https://img.shields.io/badge/Turborepo-Monorepo-EF4444?logo=turborepo)](https://turbo.build/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-blue?logo=typescript)](https://www.typescriptlang.org/)
[![Prisma](https://img.shields.io/badge/Prisma-ORM-2D3748?logo=prisma)](https://www.prisma.io/)
[![Tailwind CSS](https://img.shields.io/badge/TailwindCSS-v4-38B2AC?logo=tailwindcss)](https://tailwindcss.com/)
[![DPDP Ready](https://img.shields.io/badge/Compliance-DPDP_Act_2023-emerald)](#security--dpdp-compliance)

> **"Your Business. Your Language. Your AI Partner."**  
> VyapaarMitra is a multilingual, voice-first AI operating system built for Indian restaurants, cafés, and QSRs. It bridges the gap between Indian vernacular speech and modern restaurant operations—from zero-install guest QR voice ordering to kitchen display management and merchant analytics.

---

## 🌟 Key Capabilities

### 1. 🎙️ Mitra AI — Multilingual Guest Voice Ordering (`apps/customer-web` & `apps/mobile`)
- **Zero-Install Dining Experience**: Diners scan a table QR code and interact immediately via mobile web without downloading an app or logging in.
- **Natural Vernacular Speech**: Speaks and understands Hindi, English, Hinglish, and Marathi natively.
- **Intelligent Cart & Recommendations**: Understands requests like *"Paneer Tikka ke do plate add kar do aur ek Butter Naan"*, checks real-time availability, and provides tailored dietary suggestions.
- **Hands-Free Confirmation**: Confirms orders through voice (*"Haan confirm kar do"*) or instant one-tap UI confirmation, instantly forwarding tickets to the kitchen.
- **Live Status & Interactive Feedback**: Live order tracking with preparation countdowns and automated post-meal star ratings and feedback collection.

### 2. ⚡ Vyapaar AI — Merchant Command Centre Assistant (`apps/web`)
- **Voice-Driven Operations**: Restaurant managers and owners can navigate pages, inspect real-time sales, and check table statuses through voice commands.
- **Action Confirmation Safeguards**: Destructive or critical write operations (such as inventory adjustments or bill settlements) render confirmation modals with audit logging before execution.
- **Role-Based Execution**: Strictly respects the active staff member's RBAC permissions.

### 3. 🍳 Kitchen Display System (KDS) & Availability Resolution
- **Real-Time Ticket Lifecycle**: Stages tickets through `NEW` ➔ `ACCEPTED` ➔ `PREPARING` ➔ `READY` ➔ `COMPLETED`.
- **Item-Level Availability Workflow**: When an ingredient runs out, kitchen staff can mark individual dishes unavailable, provide reason codes, suggest replacements, and seamlessly notify customer devices via Server-Sent Events (SSE).

### 4. 📦 POS Billing & Recipe-Based Inventory
- **Real-Time Recipe Consumption**: Placing an order atomically reserves ingredient quantities; kitchen completion consumes stock via transactional ledgers.
- **Payment Handling**: Supports Cash on Delivery, Split Bills, and Simulated UPI workflows with HMAC-SHA256 webhook validation and replay deduplication.
- **Multi-Outlet Inventory**: Tracks unit costs, safety thresholds, on-hand inventory, and supplier reorders.

---

## 🏛️ System Architecture

VyapaarMitra is engineered as a high-performance **pnpm + Turborepo** monorepo:

```
vyapaarmitra/
├── apps/
│   ├── api/             # NestJS 10 REST API, WebSockets (/ws/voice), SSE streams, AI Orchestration
│   ├── web/             # Next.js 15 Merchant Command Centre, KDS, POS & Public Showcase
│   ├── customer-web/    # Next.js 15 Zero-install Guest QR PWA with Voice Orb
│   ├── mobile/          # React Native + Expo Router cross-platform Mitra AI App
│   └── worker/          # Background worker for transactional outbox events & notifications
├── packages/
│   ├── database/        # Prisma Schema (40+ models), migrations, and PostgreSQL seeders
│   ├── shared-types/    # Shared TypeScript DTOs, Enums, and API interfaces
│   ├── validation/      # Zod runtime validation schemas
│   ├── design-tokens/   # Typography, Tailwind themes, and brand color system
│   └── i18n/            # Multilingual dictionaries (EN, HI, MR)
└── docs/                # Architecture specifications, ERDs, API contracts, and guides
```

```mermaid
graph TD
    subgraph Clients
        Guest[Customer Mobile / QR PWA]
        Merchant[Merchant Dashboard & KDS]
        MobileApp[Mitra AI Expo App]
    end

    subgraph Backend Services
        API[NestJS Core API - Port 4000]
        WS[WebSocket Voice Bridge - /ws/voice]
        Worker[Outbox Worker Service]
    end

    subgraph Persistence & AI
        PG[(PostgreSQL 17 - Prisma ORM)]
        AIProvider[Sarvam AI / Groq / Fallback Engine]
    end

    Guest -->|HTTP / SSE| API
    Guest -->|16kHz PCM16 Audio| WS
    Merchant -->|HTTP / SSE| API
    MobileApp -->|HTTP / Voice| API
    
    WS -->|Saaras v4 / Bulbul v4| AIProvider
    API -->|Transactional Ledger| PG
    Worker -->|Polls Outbox Events| PG
```

---

## 🚀 Quickstart Guide

### 1. Prerequisites
- **Node.js**: `v20.x` or higher
- **pnpm**: `v9.x` or higher
- **PostgreSQL**: `v17.x` (or Docker)

### 2. Environment Configuration
Copy the provided `.env.example` to `.env` in the root directory:

```bash
cp .env.example .env
```

> **Security Note**: Never commit your `.env` or production secrets. For local development, all features work out-of-the-box using the built-in deterministic fallback AI engine even without third-party API keys.

### 3. Database Initialization & Seeding
Start your PostgreSQL instance (e.g. on port `5433` or via Docker):

```bash
# Generate Prisma client
pnpm db:generate

# Push database schema
pnpm db:push

# Seed demo restaurant ("Spice Garden — Demo Restaurant")
pnpm db:seed
```

### 4. Run the Full Application Stack
Start all services concurrently with a single command:

```bash
pnpm dev
```

The stack will start on the following endpoints:
- **Merchant Web Dashboard**: [http://localhost:3000](http://localhost:3000)
- **Customer QR PWA**: [http://localhost:3001](http://localhost:3001)
- **Core API & Swagger**: [http://localhost:4000/api/docs](http://localhost:4000/api/docs)

---

## ☁️ Cloud Deployment (AWS)

VyapaarMitra includes production-ready **Terraform** Infrastructure-as-Code and an automated **GitHub Actions CI/CD** pipeline for AWS (`ap-south-1` Mumbai):
- **Managed Compute:** AWS App Runner (API, Merchant Web, Customer Web) + Amazon ECS Fargate (Background Outbox Worker).
- **Managed Database:** Amazon RDS PostgreSQL 17 (Multi-AZ, automated backups, encrypted with AWS KMS).
- **Container Registry:** Amazon ECR with automated security vulnerability scanning.
- **Runbook:** Detailed step-by-step instructions available in [AWS_DEPLOYMENT_RUNBOOK.md](file:///c:/Users/Abhishek/Downloads/vyparmitra/docs/operations/AWS_DEPLOYMENT_RUNBOOK.md).

---

## 🔑 Demo Access Credentials (Local Development)

All demo accounts come pre-configured in the seed data for **Spice Garden**:

| Role | Email | Password | Allowed Capabilities |
| :--- | :--- | :--- | :--- |
| **Owner** | `owner@spicegarden.demo` | `Demo@12345` | Full admin privileges, financials, analytics |
| **Manager** | `manager@spicegarden.demo` | `Demo@12345` | Staff management, POS, inventory, reports |
| **Cashier** | `cashier@spicegarden.demo` | `Demo@12345` | POS terminal, billing, order creation |
| **Kitchen Staff** | `kitchen@spicegarden.demo` | `Demo@12345` | KDS ticket management, ingredient reporting |

### Guest QR Demo Link
Experience Mitra AI directly as a diner at Table 07:  
👉 **[http://localhost:3001/t/sg-mumbai-table-07-demo-qr-token](http://localhost:3001/t/sg-mumbai-table-07-demo-qr-token)**

---

## 🔒 Security & DPDP Compliance

- **Multi-Tenant Isolation**: Every database record is partitioned by `tenantId`. Services and repositories enforce tenant constraints on every read and write.
- **Authentication & Authorization**: Password hashing using **scrypt**, short-lived JWT access tokens (`15m`), rotating HttpOnly refresh cookies (`7d`), and token blocklisting for secure logout.
- **Digital Personal Data Protection (DPDP) Act 2023 Compliance**:
  - Zero-retention guest session architecture (guest orders require no personal PII).
  - Explicit customer consent tracking for feedback ratings.
  - Granular Role-Based Access Control (RBAC) across 8 defined restaurant roles.
- **Webhook Security**: Inbound aggregator and payment webhooks enforce HMAC-SHA256 signature verification with timestamp anti-replay validation.

---

## 🧪 Testing & Quality Assurance

Run the comprehensive unit, integration, and security test suites:

```bash
# Run API test suite (acceptance, RBAC, tenant isolation, and workflows)
pnpm --filter @vyapaarmitra/api test

# Type checking across all workspaces
pnpm typecheck

# Linting
pnpm lint
```

---

## 📄 License & Intellectual Property

VyapaarMitra is proprietary software developed for modern commerce. All rights reserved.
