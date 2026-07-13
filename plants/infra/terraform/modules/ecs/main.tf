terraform {
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.0"
    }
  }
}

locals {
  name_prefix = "${var.app_name}-${var.environment}"
}

# IAM role for ECS task execution
resource "aws_iam_role" "ecs_task_execution" {
  name = "${local.name_prefix}-task-execution"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Action    = "sts:AssumeRole"
      Effect    = "Allow"
      Principal = { Service = "ecs-tasks.amazonaws.com" }
    }]
  })
}

resource "aws_iam_role_policy_attachment" "ecs_task_execution_policy" {
  role       = aws_iam_role.ecs_task_execution.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AmazonECSTaskExecutionRolePolicy"
}

# Allow task execution role to read SSM secrets referenced in the task definition
resource "aws_iam_role_policy" "ecs_task_ssm" {
  name = "${local.name_prefix}-ssm-read"
  role = aws_iam_role.ecs_task_execution.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect = "Allow"
      Action = [
        "ssm:GetParameters",
        "secretsmanager:GetSecretValue",
        "kms:Decrypt"
      ]
      Resource = [
        "arn:aws:ssm:${var.aws_region}:*:parameter/${local.name_prefix}/*"
      ]
    }]
  })
}

# IAM role for the running task (DynamoDB access)
resource "aws_iam_role" "ecs_task" {
  name = "${local.name_prefix}-task"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Action    = "sts:AssumeRole"
      Effect    = "Allow"
      Principal = { Service = "ecs-tasks.amazonaws.com" }
    }]
  })
}

resource "aws_iam_role_policy" "ecs_task_dynamodb" {
  name = "${local.name_prefix}-dynamodb"
  role = aws_iam_role.ecs_task.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect = "Allow"
      Action = [
        "dynamodb:GetItem",
        "dynamodb:PutItem",
        "dynamodb:UpdateItem",
        "dynamodb:DeleteItem",
        "dynamodb:Query",
        "dynamodb:Scan"
      ]
      Resource = [
        "arn:aws:dynamodb:${var.aws_region}:*:table/${var.dynamodb_table_entitlements}",
        "arn:aws:dynamodb:${var.aws_region}:*:table/${var.dynamodb_table_entitlements}/index/*",
        "arn:aws:dynamodb:${var.aws_region}:*:table/${var.dynamodb_table_areas}",
        "arn:aws:dynamodb:${var.aws_region}:*:table/${var.dynamodb_table_plants}",
        "arn:aws:dynamodb:${var.aws_region}:*:table/${var.dynamodb_table_species}",
      ]
    }]
  })
}

resource "aws_cloudwatch_log_group" "app" {
  name              = "/ecs/${local.name_prefix}"
  retention_in_days = 30
}

resource "aws_ecs_task_definition" "app" {
  family                   = local.name_prefix
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = 256
  memory                   = 512
  execution_role_arn       = aws_iam_role.ecs_task_execution.arn
  task_role_arn            = aws_iam_role.ecs_task.arn

  container_definitions = jsonencode([{
    name      = var.app_name
    image     = var.ecr_image_uri
    essential = true

    portMappings = [{
      containerPort = var.container_port
      protocol      = "tcp"
    }]

    # Non-sensitive runtime configuration passed as plain environment variables
    environment = [
      { name = "PORT",                         value = tostring(var.container_port) },
      { name = "AWS_REGION",                   value = var.aws_region },
      { name = "COGNITO_USER_POOL_ID",         value = var.cognito_user_pool_id },
      { name = "DYNAMODB_TABLE_ENTITLEMENTS",  value = var.dynamodb_table_entitlements },
      { name = "DYNAMODB_TABLE_AREAS",         value = var.dynamodb_table_areas },
      { name = "DYNAMODB_TABLE_PLANTS",        value = var.dynamodb_table_plants },
      { name = "DYNAMODB_TABLE_SPECIES",       value = var.dynamodb_table_species },
    ]

    # Sensitive values are injected from SSM Parameter Store at task start,
    # keeping them out of the task definition JSON returned by DescribeTaskDefinition.
    secrets = [
      {
        name      = "REVENUECAT_WEBHOOK_SECRET"
        valueFrom = "arn:aws:ssm:${var.aws_region}:${var.account_id}:parameter/${local.name_prefix}/revenuecat-webhook-secret"
      },
      {
        name      = "METRICS_API_KEY"
        valueFrom = "arn:aws:ssm:${var.aws_region}:${var.account_id}:parameter/${local.name_prefix}/metrics-api-key"
      },
      {
        name      = "ANTHROPIC_API_KEY"
        valueFrom = "arn:aws:ssm:${var.aws_region}:${var.account_id}:parameter/${local.name_prefix}/anthropic-api-key"
      },
    ]

    logConfiguration = {
      logDriver = "awslogs"
      options = {
        "awslogs-group"         = aws_cloudwatch_log_group.app.name
        "awslogs-region"        = var.aws_region
        "awslogs-stream-prefix" = "ecs"
      }
    }
  }])
}

resource "aws_ecs_cluster" "app" {
  name = local.name_prefix
}

resource "aws_ecs_service" "app" {
  name            = local.name_prefix
  cluster         = aws_ecs_cluster.app.id
  task_definition = aws_ecs_task_definition.app.arn
  desired_count   = var.desired_count
  launch_type     = "FARGATE"

  network_configuration {
    subnets          = var.subnet_ids
    security_groups  = [aws_security_group.app.id]
    assign_public_ip = false
  }
}

resource "aws_security_group" "app" {
  name        = "${local.name_prefix}-sg"
  description = "ECS task security group"
  vpc_id      = var.vpc_id

  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }
}
