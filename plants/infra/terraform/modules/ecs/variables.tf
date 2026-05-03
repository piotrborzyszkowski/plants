variable "app_name" { type = string }
variable "environment" { type = string }
variable "aws_region" { type = string }
variable "account_id" { type = string }
variable "ecr_image_uri" { type = string }
variable "cognito_user_pool_id" { type = string }
variable "dynamodb_table_entitlements" { type = string }
variable "dynamodb_table_areas" { type = string }
variable "dynamodb_table_plants" { type = string }
variable "dynamodb_table_species" { type = string }
variable "vpc_id" { type = string }
variable "subnet_ids" { type = list(string) }
variable "container_port" { type = number; default = 3000 }
variable "desired_count" { type = number; default = 1 }
