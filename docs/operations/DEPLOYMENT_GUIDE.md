# VyapaarMitra — Operations, Deployment & Runbook

## 1. Local Development Quickstart
1. Ensure PostgreSQL 17 is running (or run `docker compose up -d postgres redis` where Docker is available).
2. Copy `.env.example` to `.env` and configure `DATABASE_URL` and `JWT_SECRET`.
3. Install dependencies: `pnpm install`
4. Push/migrate database & seed `Spice Garden — Demo Restaurant`:
   - `pnpm db:migrate`
   - `pnpm db:seed`
5. Start all services: `pnpm dev`
   - Public Site & Merchant Dashboard: `http://localhost:3000`
   - Mitra AI Customer Web (QR PWA): `http://localhost:3001`
   - Backend API & Swagger: `http://localhost:4000/api/v1` & `http://localhost:4000/api/docs`

## 2. Production Reference Architecture (AWS Mumbai `ap-south-1`)
- **Compute:** Amazon ECS (Fargate) running containerized `apps/api`, `apps/worker`, `apps/web`, and `apps/customer-web`.
- **Database:** Amazon RDS for PostgreSQL 17 (Multi-AZ, automated daily snapshots + PITR, encrypted at rest with KMS).
- **Cache/Queues:** Amazon ElastiCache for Redis (TLS enabled).
- **Storage & Edge:** Amazon S3 (private bucket, presigned URLs) + CloudFront CDN + AWS WAF + ACM TLS certificates.
- **Secrets & Observability:** AWS Secrets Manager, CloudWatch structured JSON logs, health checks (`/api/v1/health`, `/api/v1/health/ready`).

## 3. Backup & Restore Procedure
- Logical backup: `pg_dump --format=custom --no-owner "$DATABASE_URL" > backup_$(date +%Y%m%d_%H%M%S).dump`
- Restore verification: `pg_restore --clean --if-exists --dbname="$RESTORE_DB_URL" backup.dump`
- Schedule monthly automated restore drills into a staging database before declaring production readiness.

## 4. Incident Response Summary
1. Detect via health/error alerts -> Triage severity (P1 data breach/outage vs P2 degraded).
2. Contain (rotate compromised secrets/tokens, disable affected integration webhook).
3. Remediate & verify data integrity via audit/outbox logs.
4. For Indian personal data breaches, follow CERT-In (6-hour reporting) and DPDP notification obligations after legal review.
