# AWS App Runner Services (API, Merchant Web, Customer Web)

# IAM Role for App Runner to pull images from ECR
resource "aws_iam_role" "apprunner_ecr_access" {
  name = "${var.project_name}-apprunner-ecr-role"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Action = "sts:AssumeRole"
        Effect = "Allow"
        Principal = {
          Service = "build.apprunner.amazonaws.com"
        }
      }
    ]
  })
}

resource "aws_iam_role_policy_attachment" "apprunner_ecr_access" {
  role       = aws_iam_role.apprunner_ecr_access.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AWSAppRunnerServicePolicyForECRAccess"
}

# App Runner VPC Connector (connects App Runner to VPC & RDS)
resource "aws_security_group" "apprunner_connector" {
  name        = "${var.project_name}-apprunner-connector-sg"
  description = "Security group for App Runner VPC Connector"
  vpc_id      = aws_vpc.main.id

  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }

  tags = {
    Name = "${var.project_name}-apprunner-connector-sg"
  }
}

resource "aws_apprunner_vpc_connector" "connector" {
  vpc_connector_name = "${var.project_name}-vpc-connector"
  subnets            = aws_subnet.private[*].id
  security_groups    = [aws_security_group.apprunner_connector.id]
}

# 1. API Service (NestJS on port 4000)
resource "aws_apprunner_service" "api" {
  service_name = "${var.project_name}-api"

  source_configuration {
    authentication_configuration {
      access_role_arn = aws_iam_role.apprunner_ecr_access.arn
    }

    image_repository {
      image_identifier      = "${aws_ecr_repository.services["api"].repository_url}:latest"
      image_repository_type = "ECR"

      image_configuration {
        port = "4000"
        runtime_environment_variables = {
          DATABASE_URL       = "postgresql://${var.db_username}:${var.db_password}@${aws_db_instance.postgres.endpoint}/${var.db_name}?schema=public"
          JWT_ACCESS_SECRET  = var.jwt_access_secret
          JWT_REFRESH_SECRET = var.jwt_refresh_secret
          JWT_ACCESS_TTL     = "15m"
          JWT_REFRESH_TTL_DAYS = "7"
          COOKIE_SECURE      = "true"
          API_PORT           = "4000"
          SARVAM_API_KEY     = var.sarvam_api_key
          GEMINI_API_KEY     = var.gemini_api_key
          GROQ_API_KEY       = var.groq_api_key
        }
      }
    }

    auto_deployments_enabled = true
  }

  network_configuration {
    egress_configuration {
      egress_type       = "VPC"
      vpc_connector_arn = aws_apprunner_vpc_connector.connector.arn
    }
  }

  instance_configuration {
    cpu    = "1024" # 1 vCPU
    memory = "2048" # 2 GB
  }

  health_check_configuration {
    protocol            = "HTTP"
    path                = "/api/v1/health"
    interval            = 10
    timeout             = 5
    healthy_threshold   = 1
    unhealthy_threshold = 5
  }

  depends_on = [
    aws_iam_role_policy_attachment.apprunner_ecr_access,
    aws_db_instance.postgres
  ]
}

# 2. Merchant Web Dashboard (Next.js 15 on port 3000)
resource "aws_apprunner_service" "web" {
  service_name = "${var.project_name}-merchant-web"

  source_configuration {
    authentication_configuration {
      access_role_arn = aws_iam_role.apprunner_ecr_access.arn
    }

    image_repository {
      image_identifier      = "${aws_ecr_repository.services["web"].repository_url}:latest"
      image_repository_type = "ECR"

      image_configuration {
        port = "3000"
        runtime_environment_variables = {
          NEXT_PUBLIC_API_URL          = "https://${aws_apprunner_service.api.service_url}/api/v1"
          NEXT_PUBLIC_CUSTOMER_WEB_URL = "https://${aws_apprunner_service.customer_web.service_url}"
        }
      }
    }

    auto_deployments_enabled = true
  }

  instance_configuration {
    cpu    = "1024"
    memory = "2048"
  }

  depends_on = [
    aws_iam_role_policy_attachment.apprunner_ecr_access
  ]
}

# 3. Mitra AI Customer QR Web (Next.js 15 on port 3001)
resource "aws_apprunner_service" "customer_web" {
  service_name = "${var.project_name}-customer-web"

  source_configuration {
    authentication_configuration {
      access_role_arn = aws_iam_role.apprunner_ecr_access.arn
    }

    image_repository {
      image_identifier      = "${aws_ecr_repository.services["customer-web"].repository_url}:latest"
      image_repository_type = "ECR"

      image_configuration {
        port = "3001"
        runtime_environment_variables = {
          NEXT_PUBLIC_API_URL = "https://${aws_apprunner_service.api.service_url}/api/v1"
        }
      }
    }

    auto_deployments_enabled = true
  }

  instance_configuration {
    cpu    = "1024"
    memory = "2048"
  }

  depends_on = [
    aws_iam_role_policy_attachment.apprunner_ecr_access
  ]
}
