# VyapaarMitra — AWS Production Deployment Runbook

> **Target Architecture:** AWS App Runner + Amazon ECS Fargate + Amazon RDS PostgreSQL 17  
> **Target Region:** `ap-south-1` (AWS Mumbai, India)  
> **Compliance:** DPDP Act 2023 Compliant Data Residency & Encryption at Rest (AWS KMS)

---

## 🏗️ Architecture Topology

```
                  ┌─────────────────────────────────────────────────────┐
                  │                 AWS Region: ap-south-1              │
                  │                                                     │
                  │  ┌───────────────────┐    ┌──────────────────────┐  │
Customer Devices ─┼─►│  App Runner (3001)│    │   App Runner (3000)  │◄─┼── Merchant Dashboard
 (Mitra AI PWA)   │  │   Customer Web    │    │     Merchant Web     │  │   (Vyapaar AI)
                  │  └────────┬──────────┘    └──────────┬───────────┘  │
                  │           │                          │              │
                  │           ▼                          ▼              │
                  │  ┌───────────────────────────────────────────────┐  │
                  │  │       App Runner (4000) - API & Voice WS      │  │
                  │  └───────────────────────┬───────────────────────┘  │
                  │                          │ (VPC Connector)          │
                  │                          ▼                          │
                  │  ┌───────────────────────────────────────────────┐  │
                  │  │            Amazon VPC (10.0.0.0/16)           │  │
                  │  │  ┌─────────────────────────┐                  │  │
                  │  │  │  Amazon RDS PostgreSQL  │◄── ECS Fargate   │  │
                  │  │  │      (Multi-AZ)         │    (Worker)      │  │
                  │  │  └─────────────────────────┘                  │  │
                  │  └───────────────────────────────────────────────┘  │
                  └─────────────────────────────────────────────────────┘
```

---

## 📋 Prerequisites

1. **AWS Account**: An active AWS account with permissions for IAM, VPC, RDS, ECR, App Runner, and ECS.
2. **Terraform CLI**: Installed locally (`>= v1.5.0`) or executed via automated CI/CD.
3. **GitHub Repository**: [https://github.com/ABHISHEK-DBZ/vyapaar-mitra.git](https://github.com/ABHISHEK-DBZ/vyapaar-mitra.git).

---

## Step 1: Configure GitHub Repository Secrets

In your GitHub repository, navigate to **Settings > Secrets and variables > Actions > New repository secret** and add the following keys:

| Secret Name | Description | Example / Note |
| :--- | :--- | :--- |
| `AWS_ACCESS_KEY_ID` | IAM User Access Key | e.g. `AKIAIOSFODNN7EXAMPLE` |
| `AWS_SECRET_ACCESS_KEY` | IAM User Secret Key | Generated in AWS IAM Console |
| `AWS_REGION` | Deployment Region | `ap-south-1` (Mumbai) |
| `DATABASE_URL` | RDS PostgreSQL Connection String | `postgresql://user:pass@rds-endpoint:5432/vyapaarmitra` |
| `NEXT_PUBLIC_API_URL` | App Runner API URL | `https://xxxxxx.ap-south-1.awsapprunner.com/api/v1` |
| `NEXT_PUBLIC_WEB_URL` | Merchant Web URL | `https://yyyyyy.ap-south-1.awsapprunner.com` |
| `NEXT_PUBLIC_CUSTOMER_WEB_URL` | Mitra AI PWA URL | `https://zzzzzz.ap-south-1.awsapprunner.com` |

---

## Step 2: Provision Infrastructure with Terraform

The repository includes a production-ready Terraform module under `infrastructure/terraform/`.

1. **Navigate to the Terraform folder:**
   ```bash
   cd infrastructure/terraform
   ```

2. **Create your secrets configuration:**
   ```bash
   cp terraform.tfvars.example terraform.tfvars
   ```

3. **Edit `terraform.tfvars` with strong secrets:**
   ```hcl
   aws_region   = "ap-south-1"
   environment  = "production"
   project_name = "vyapaarmitra"

   db_name      = "vyapaarmitra"
   db_username  = "vyapaar_admin"
   db_password  = "YourSuperSecurePassword_2026!"

   jwt_access_secret  = "YOUR_RANDOM_32_CHAR_ACCESS_SECRET"
   jwt_refresh_secret = "YOUR_RANDOM_32_CHAR_REFRESH_SECRET"
   
   # Optional: Add your Sarvam API Key
   sarvam_api_key = "sk_ybzv3bjw_..."
   ```

4. **Initialize and apply Terraform:**
   ```bash
   terraform init
   terraform plan -out=tfplan
   terraform apply tfplan
   ```

5. **Capture Terraform Outputs:**
   Terraform will display:
   - `api_service_url`: e.g. `https://xxxxxx.ap-south-1.awsapprunner.com`
   - `merchant_web_url`: e.g. `https://yyyyyy.ap-south-1.awsapprunner.com`
   - `customer_web_url`: e.g. `https://zzzzzz.ap-south-1.awsapprunner.com`
   - `rds_endpoint`: e.g. `vyapaarmitra-db.xxxxxx.ap-south-1.rds.amazonaws.com:5432`

---

## Step 3: Trigger Automated Build & Deployment

Once Terraform creates the ECR repositories and App Runner services, you can trigger the automated build pipeline in two ways:

### Option A: Via GitHub Actions (Zero Local Docker Required)
1. Push any commit to `main` branch or go to **GitHub > Actions > Deploy to AWS (App Runner + ECS) > Run workflow**.
2. GitHub Actions will:
   - Authenticate to Amazon ECR.
   - Build all 4 Docker containers (`api`, `web`, `customer-web`, `worker`).
   - Push containers to your AWS ECR registry.
   - Execute database schema push on RDS (`pnpm db:push`).
   - App Runner will automatically detect the new image and redeploy with zero downtime!

### Option B: Manual CLI Build & Push (If Docker is installed locally)
```bash
# Log in to ECR
aws ecr get-login-password --region ap-south-1 | docker login --username AWS --password-stdin <AWS_ACCOUNT_ID>.dkr.ecr.ap-south-1.amazonaws.com

# Build & Push API
docker build -t <AWS_ACCOUNT_ID>.dkr.ecr.ap-south-1.amazonaws.com/vyapaarmitra/api:latest -f infrastructure/docker/Dockerfile.api .
docker push <AWS_ACCOUNT_ID>.dkr.ecr.ap-south-1.amazonaws.com/vyapaarmitra/api:latest

# Build & Push Web
docker build -t <AWS_ACCOUNT_ID>.dkr.ecr.ap-south-1.amazonaws.com/vyapaarmitra/web:latest -f infrastructure/docker/Dockerfile.web .
docker push <AWS_ACCOUNT_ID>.dkr.ecr.ap-south-1.amazonaws.com/vyapaarmitra/web:latest

# Build & Push Customer Web
docker build -t <AWS_ACCOUNT_ID>.dkr.ecr.ap-south-1.amazonaws.com/vyapaarmitra/customer-web:latest -f infrastructure/docker/Dockerfile.customer-web .
docker push <AWS_ACCOUNT_ID>.dkr.ecr.ap-south-1.amazonaws.com/vyapaarmitra/customer-web:latest

# Build & Push Worker
docker build -t <AWS_ACCOUNT_ID>.dkr.ecr.ap-south-1.amazonaws.com/vyapaarmitra/worker:latest -f infrastructure/docker/Dockerfile.worker .
docker push <AWS_ACCOUNT_ID>.dkr.ecr.ap-south-1.amazonaws.com/vyapaarmitra/worker:latest
```

---

## Step 4: Seed Database with Demo Restaurant

To populate your live AWS database with the pre-configured **Spice Garden** outlet and Table 07 demo QR token:

```bash
# Set remote DATABASE_URL in your terminal
export DATABASE_URL="postgresql://vyapaar_admin:YourPassword@<rds_endpoint>:5432/vyapaarmitra?schema=public"

# Run database push and seed
pnpm db:push
pnpm db:seed
```

---

## Step 5: Custom Domain & Free SSL Setup

AWS App Runner provides free, automatically renewed SSL certificates via AWS Certificate Manager (ACM):

1. Open **AWS App Runner Console > Choose Service (`vyapaarmitra-web`) > Custom domains**.
2. Click **Link domain** and enter your domain (e.g. `app.vyapaarmitra.in`).
3. Add the generated CNAME records to your DNS provider (Cloudflare, GoDaddy, or Route 53).
4. Validation completes within 10–20 minutes, and HTTPS will be live automatically.

---

## 💰 Monthly AWS Cost Estimate (Mumbai Region)

| Resource | Configuration | Estimated Cost |
| :--- | :--- | :--- |
| **Amazon RDS PostgreSQL** | `db.t4g.micro` (1 vCPU, 1 GB RAM, 20GB GP3 SSD) | ~$14.50 / month |
| **AWS App Runner (API)** | 1 vCPU, 2 GB RAM (Auto-pause when idle) | ~$10.00 – $22.00 / month |
| **AWS App Runner (Web)** | 1 vCPU, 2 GB RAM | ~$10.00 – $20.00 / month |
| **AWS App Runner (Customer Web)** | 1 vCPU, 2 GB RAM | ~$10.00 – $20.00 / month |
| **ECS Fargate (Worker)** | 0.25 vCPU, 0.5 GB RAM | ~$4.50 / month |
| **Amazon ECR** | Storage for 4 microservices (~10GB) | ~$1.00 / month |
| **Total Estimated Cost** | **Fully managed, zero server patching** | **~$50 – $75 / month** (₹4,200 – ₹6,200) |
