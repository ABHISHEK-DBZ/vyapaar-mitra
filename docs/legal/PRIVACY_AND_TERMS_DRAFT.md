# VyapaarMitra — Privacy Policy & Terms (Working Drafts)

> **DRAFT NOTICE:** Working product drafts prepared for engineering alignment. Must be reviewed, finalized, and populated with verified legal entity details (`[LEGAL_ENTITY_NAME]`, `[REGISTERED_ADDRESS]`, `[GRIEVANCE_OFFICER_EMAIL]`) by qualified Indian legal counsel prior to public launch.

## 1. Privacy Policy Draft Summary
- **Data Collected:**
  - *Dine-in Guests:* Table session identifier, order items, preferred language, optional name/phone/feedback if voluntarily provided. No mandatory signup.
  - *Voice Interactions:* Microphone audio is accessed only upon explicit user action to transcribe ordering requests. Raw audio is not stored on VyapaarMitra servers by default.
  - *Merchant Users:* Name, business email/phone, role, outlet details, operational records, audit logs.
- **Purpose:** Fulfilling food orders, kitchen preparation, billing, business analytics, and operational security.
- **Third-Party Processors:** Cloud hosting, optional configured speech/LLM providers (disclosed when enabled), and authorized Payment Service Providers (PSPs).
- **Retention & Rights:** Guests and merchants may request access, correction, consent withdrawal, or deletion via `/api/v1/privacy/requests` or `[GRIEVANCE_OFFICER_EMAIL]`, subject to statutory tax/accounting retention obligations.

## 2. Terms & Conditions Draft Summary
- **Platform Role:** VyapaarMitra provides SaaS software and AI ordering tools to independent restaurants. Food quality, pricing, taxes, allergens, and fulfillment are the responsibility of the respective restaurant merchant.
- **AI & Allergen Disclaimer:** Mitra AI and Vyapaar AI assist with menu discovery and operational summaries. For severe food allergies or medical dietary needs, customers must confirm directly with restaurant staff.
- **Payments & Refunds:** Cash and authorized PSP payments are settled with the restaurant. Demo/sandbox environments display explicit `SIMULATED` badges and transfer no real funds.

## 3. Legal Review Checklist
- [ ] Populate verified Indian corporate entity, CIN, registered office, and Grievance Officer contact.
- [ ] Confirm latest MeitY DPDP Act 2023 / DPDP Rules 2025 commencement dates.
- [ ] Finalize Merchant SaaS Agreement & Data Processing Agreement (DPA) before merchant onboarding.
- [ ] Review FSSAI and GST display requirements per state/restaurant category.
