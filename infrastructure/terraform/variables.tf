variable "aws_region" {
  description = "AWS deployment region"
  type        = string
  default     = "ap-south-1" # AWS Mumbai
}

variable "environment" {
  description = "Deployment environment name"
  type        = string
  default     = "production"
}

variable "project_name" {
  description = "Project name prefix for AWS resources"
  type        = string
  default     = "vyapaarmitra"
}

variable "db_name" {
  description = "RDS PostgreSQL database name"
  type        = string
  default     = "vyapaarmitra"
}

variable "db_username" {
  description = "RDS PostgreSQL master username"
  type        = string
  default     = "vyapaar_admin"
}

variable "db_password" {
  description = "RDS PostgreSQL master password (at least 12 characters)"
  type        = string
  sensitive   = true
}

variable "db_instance_class" {
  description = "RDS PostgreSQL instance class"
  type        = string
  default     = "db.t4g.micro"
}

variable "jwt_access_secret" {
  description = "JWT Access Token Secret (at least 32 characters)"
  type        = string
  sensitive   = true
}

variable "jwt_refresh_secret" {
  description = "JWT Refresh Token Secret (at least 32 characters)"
  type        = string
  sensitive   = true
}

variable "sarvam_api_key" {
  description = "Sarvam AI API Key (optional)"
  type        = string
  default     = ""
  sensitive   = true
}

variable "gemini_api_key" {
  description = "Google Gemini API Key (optional)"
  type        = string
  default     = ""
  sensitive   = true
}

variable "groq_api_key" {
  description = "Groq API Key (optional)"
  type        = string
  default     = ""
  sensitive   = true
}
