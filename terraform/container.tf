# Phase 6.3b: the container from container/ running on ECS/Fargate,
# in a public subnet with its own public IP (no NAT Gateway, no load balancer).

data "aws_region" "current" {}

# --- Image repository ---------------------------------------------------------

# The image is pushed here before the service can start (see docs/roteiro/README.md).
resource "aws_ecr_repository" "app" {
  name         = "marketplace-container"
  force_delete = true # terraform destroy also deletes the pushed images
}

# --- Logs ---------------------------------------------------------------------

resource "aws_cloudwatch_log_group" "app" {
  name = "/ecs/marketplace-container"
}

# --- Permissions (least privilege) --------------------------------------------

# Used by ECS itself (not by the app) to pull the image, read the database
# secret and write logs. The app calls no AWS API, so there is no task role.
resource "aws_iam_role" "task_execution" {
  name = "marketplace-container-execution"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Service = "ecs-tasks.amazonaws.com" }
      Action    = "sts:AssumeRole"
    }]
  })
}

resource "aws_iam_role_policy" "task_execution" {
  name = "pull-image-read-secret-write-logs"
  role = aws_iam_role.task_execution.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect   = "Allow"
        Action   = "ecr:GetAuthorizationToken" # does not support a specific resource
        Resource = "*"
      },
      {
        Effect   = "Allow"
        Action   = ["ecr:BatchCheckLayerAvailability", "ecr:GetDownloadUrlForLayer", "ecr:BatchGetImage"]
        Resource = aws_ecr_repository.app.arn
      },
      {
        # The secret uses the AWS managed key (aws/secretsmanager): no kms:Decrypt needed.
        Effect   = "Allow"
        Action   = "secretsmanager:GetSecretValue"
        Resource = aws_db_instance.main.master_user_secret[0].secret_arn
      },
      {
        Effect   = "Allow"
        Action   = ["logs:CreateLogStream", "logs:PutLogEvents"]
        Resource = "${aws_cloudwatch_log_group.app.arn}:*"
      },
    ]
  })
}

# --- Network access -----------------------------------------------------------

resource "aws_security_group" "app" {
  name        = "marketplace-app"
  description = "API container: port 8080 open to the internet"
  vpc_id      = aws_vpc.main.id
}

resource "aws_vpc_security_group_ingress_rule" "app_http" {
  security_group_id = aws_security_group.app.id
  cidr_ipv4         = "0.0.0.0/0"
  ip_protocol       = "tcp"
  from_port         = 8080
  to_port           = 8080
}

# Outbound: ECR, Secrets Manager and CloudWatch (through the Internet Gateway) and the database.
resource "aws_vpc_security_group_egress_rule" "app_all" {
  security_group_id = aws_security_group.app.id
  cidr_ipv4         = "0.0.0.0/0"
  ip_protocol       = "-1"
}

# The rule promised in 6.2: PostgreSQL accepts connections only from the container.
resource "aws_vpc_security_group_ingress_rule" "db_from_app" {
  security_group_id            = aws_security_group.db.id
  referenced_security_group_id = aws_security_group.app.id
  ip_protocol                  = "tcp"
  from_port                    = 5432
  to_port                      = 5432
}

# --- ECS ----------------------------------------------------------------------

resource "aws_ecs_cluster" "main" {
  name = "marketplace"
}

resource "aws_ecs_task_definition" "app" {
  family                   = "marketplace-container"
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = "256" # 0.25 vCPU, the minimum
  memory                   = "512" # MB, the minimum for 0.25 vCPU
  execution_role_arn       = aws_iam_role.task_execution.arn

  runtime_platform {
    operating_system_family = "LINUX"
    cpu_architecture        = "X86_64" # the image is built with --platform linux/amd64
  }

  container_definitions = jsonencode([{
    name         = "app"
    image        = "${aws_ecr_repository.app.repository_url}:latest"
    essential    = true
    portMappings = [{ containerPort = 8080, protocol = "tcp" }]

    environment = [
      { name = "DB_HOST", value = aws_db_instance.main.address },
      { name = "DB_NAME", value = aws_db_instance.main.db_name },
      { name = "DB_USER", value = aws_db_instance.main.username },
    ]

    # ECS reads the "password" key of the RDS-managed secret and passes it as an
    # environment variable: the password never shows up in Terraform or in the code.
    secrets = [{
      name      = "DB_PASSWORD"
      valueFrom = "${aws_db_instance.main.master_user_secret[0].secret_arn}:password::"
    }]

    logConfiguration = {
      logDriver = "awslogs"
      options = {
        awslogs-group         = aws_cloudwatch_log_group.app.name
        awslogs-region        = data.aws_region.current.region
        awslogs-stream-prefix = "app"
      }
    }
  }])
}

# Keeps one copy of the container running, with a public IP in a public subnet.
resource "aws_ecs_service" "app" {
  name            = "marketplace-app"
  cluster         = aws_ecs_cluster.main.id
  task_definition = aws_ecs_task_definition.app.arn
  desired_count   = 1
  launch_type     = "FARGATE"

  network_configuration {
    subnets          = aws_subnet.public[*].id
    security_groups  = [aws_security_group.app.id]
    assign_public_ip = true
  }
}
