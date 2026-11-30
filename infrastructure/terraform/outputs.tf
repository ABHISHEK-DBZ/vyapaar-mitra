output "api_service_url" {
  description = "Public URL for VyapaarMitra API"
  value       = "https://${aws_apprunner_service.api.service_url}"
}

output "merchant_web_url" {
  description = "Public URL for VyapaarMitra Merchant Command Centre"
  value       = "https://${aws_apprunner_service.web.service_url}"
}

output "customer_web_url" {
  description = "Public URL for Mitra AI Customer QR Web"
  value       = "https://${aws_apprunner_service.customer_web.service_url}"
}

output "rds_endpoint" {
  description = "PostgreSQL RDS connection endpoint"
  value       = aws_db_instance.postgres.endpoint
}

output "ecr_repository_urls" {
  description = "Amazon ECR Repository URLs"
  value = {
    for k, v in aws_ecr_repository.services : k => v.repository_url
  }
}
