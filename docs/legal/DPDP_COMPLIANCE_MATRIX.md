# VyapaarMitra — Indian Legal & DPDP Compliance Matrix (Working Draft)

> **IMPORTANT DISCLAIMER:** This document and all drafts under `docs/legal/` are engineering and compliance working drafts—NOT legal advice or legal opinions. Qualified Indian legal counsel MUST review and approve all legal policies, agreements, and statutory obligations before public production launch. No fake legal entity, registration number, lawyer name, or address is included.

## 1. Applicable Indian Statutory Framework Tracker

| Law / Rule | Key Provisions | Commencement / Status | Primary Applicability | Engineering Implication | Responsibility Split | Legal Review Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Digital Personal Data Protection Act, 2023 (DPDP Act)** | Notice, Consent (Sec 6), Consent Withdrawal, Data Principal Rights (Sec 11-14), Safeguards & Breach Notification (Sec 8), Children's Data (Sec 9) | Phased commencement — verify latest MeitY Gazette notifications before each release | Platform & Merchants processing digital personal data in India | Implement consent ledger (`consent_records`), privacy rights requests (`privacy_requests`), purpose limitation, retention policies, breach runbook | Restaurant Merchant = Data Fiduciary for guest dining data; VyapaarMitra = Data Processor (and Fiduciary for merchant account data) | PENDING_COUNSEL_REVIEW |
| **DPDP Rules, 2025** | Notice format, verifiable consent, breach intimation timelines, retention schedules | Phased commencement — verify official Gazette effective dates | Platform & Merchants | Configurable retention windows, export/deletion APIs, explicit notice UI | Shared (Platform provides controls; Merchant configures notices) | PENDING_COUNSEL_REVIEW |
| **Information Technology Act, 2000 & IT Rules** | Sec 43A / Reasonable Security Practices, CERT-In 2022 Directions (6-hour incident reporting, log retention) | In force | Platform infrastructure & API | Centralized audit/security logging, NTP-synced UTC timestamps, incident response runbook | VyapaarMitra Platform Operator | PENDING_COUNSEL_REVIEW |
| **Consumer Protection Act, 2019 & E-Commerce Rules** | Transparent pricing, cancellation/refund disclosures, grievance officer | In force | Customer ordering & merchant billing | Clear subtotal/tax/total readback before order confirmation; grievance contact placeholders | Restaurant Merchant (goods/food) & Platform (software) | PENDING_COUNSEL_REVIEW |
| **CGST / SGST Acts & Invoicing Rules** | Tax rates, GSTIN display, invoice numbering | In force | Merchant POS & Billing | Configurable tax rates & GSTIN per outlet; never hardcode universal GST rate | Restaurant Merchant (tax filings & rate accuracy) | PENDING_COUNSEL_REVIEW |
| **FSSAI Act, 2006 & Regulations** | Food safety, FSSAI license display, allergen/veg-nonveg disclosures | In force | Restaurant menu & food preparation | Menu schema supports FSSAI license number, Veg/Non-Veg indicator, allergen tags; Mitra AI never fabricates allergen safety | Restaurant Merchant | PENDING_COUNSEL_REVIEW |
| **RBI Payment Aggregator / UPI Guidelines** | Tokenization, no raw card storage, authorized PSPs | In force | Online/UPI payments | Use authorized PSP adapters only; never store card PAN/CVV; clearly label demo simulation | PSP + Platform + Merchant | PENDING_COUNSEL_REVIEW |

## 2. Voice & AI Privacy Controls Implemented in Engineering
1. Microphone permission is requested **only** when the user explicitly taps the voice button.
2. Raw voice audio is **not** persisted on the server by default; browser STT processes speech into an editable transcript.
3. Text fallback is always available alongside voice.
4. No customer transcripts are used for model training without a separate lawful basis and explicit opt-in.
5. Guest ordering requires **zero mandatory account creation** or unnecessary personal data collection.
