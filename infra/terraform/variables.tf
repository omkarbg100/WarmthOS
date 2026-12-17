variable "project" {
  type    = string
  default = "warmthos"
}

variable "environment" {
  type    = string
  default = "aws"
}

variable "aws_region" {
  type    = string
  default = "us-east-1"
}

variable "internal_service_secret" {
  type      = string
  default   = "change-me-internal-service-secret"
  sensitive = true
}
