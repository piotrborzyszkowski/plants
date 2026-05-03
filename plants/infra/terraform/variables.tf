variable "aws_region" {
  description = "AWS region"
  type        = string
  default     = "us-east-1"
}

variable "environment" {
  description = "Deployment environment (e.g. prod, staging)"
  type        = string
}

variable "app_name" {
  description = "Application name used for resource naming"
  type        = string
  default     = "plants-api"
}

variable "ecr_image_uri" {
  description = "Full ECR image URI including tag"
  type        = string
}

variable "cognito_user_pool_id" {
  description = "Cognito User Pool ID for JWT validation"
  type        = string
}

variable "dynamodb_table_entitlements" {
  description = "DynamoDB table name for entitlements"
  type        = string
  default     = "plants-entitlements"
}

variable "dynamodb_table_areas" {
  description = "DynamoDB table name for areas"
  type        = string
  default     = "plants-areas"
}

variable "dynamodb_table_plants" {
  description = "DynamoDB table name for plants"
  type        = string
  default     = "plants-plants"
}

variable "dynamodb_table_species" {
  description = "DynamoDB table name for species"
  type        = string
  default     = "plants-species"
}

variable "dynamodb_gsi_definitions" {
  description = "List of GSI definitions to add to DynamoDB tables"
  type = list(object({
    name               = string
    hash_key           = string
    range_key          = optional(string)
    projection_type    = string
    non_key_attributes = optional(list(string))
  }))
  default = []
}

variable "vpc_id" {
  description = "VPC ID for ECS tasks"
  type        = string
}

variable "subnet_ids" {
  description = "Subnet IDs for ECS tasks"
  type        = list(string)
}

variable "container_port" {
  description = "Port the container listens on"
  type        = number
  default     = 3000
}

variable "desired_count" {
  description = "Desired number of ECS task instances"
  type        = number
  default     = 1
}
