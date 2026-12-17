terraform {
  required_version = ">= 1.6.0"
  required_providers {
    aws = { source = "hashicorp/aws", version = "~> 5.0" }
  }
}

provider "aws" {
  region = var.aws_region
}

data "aws_caller_identity" "current" {}

locals {
  name = "${var.project}-${var.environment}"
  services = {
    gateway      = { port = 3000, cpu = 256, memory = 512, path = "/health" }
    auth         = { port = 3001, cpu = 256, memory = 512, path = "/health" }
    relief-core  = { port = 3002, cpu = 256, memory = 512, path = "/health" }
    ai-agent     = { port = 3003, cpu = 512, memory = 1024, path = "/health" }
    admin-audit  = { port = 3004, cpu = 256, memory = 512, path = "/health" }
    notification = { port = 3005, cpu = 256, memory = 512, path = "/health" }
    workflow-runner = { port = 3006, cpu = 256, memory = 512, path = "/health" }
  }
}

resource "aws_ecr_repository" "svc" {
  for_each             = local.services
  name                 = "${var.project}-${each.key}"
  image_tag_mutability = "MUTABLE"
  force_delete         = true
  image_scanning_configuration { scan_on_push = true }
}

resource "aws_cloudwatch_log_group" "svc" {
  for_each          = local.services
  name              = "/${var.project}/${var.environment}/${each.key}"
  retention_in_days = 14
}

module "vpc" {
  source  = "terraform-aws-modules/vpc/aws"
  version = "~> 5.0"
  name = local.name
  cidr = "10.42.0.0/16"
  azs             = ["${var.aws_region}a", "${var.aws_region}b"]
  public_subnets  = ["10.42.1.0/24", "10.42.2.0/24"]
  private_subnets = ["10.42.11.0/24", "10.42.12.0/24"]
  enable_nat_gateway = true
  single_nat_gateway = true
}

resource "aws_ecs_cluster" "this" {
  name = local.name
  setting { name = "containerInsights" value = "enabled" }
}

resource "aws_security_group" "alb" {
  name   = "${local.name}-alb"
  vpc_id = module.vpc.vpc_id
  ingress { from_port=80 to_port=80 protocol="tcp" cidr_blocks=["0.0.0.0/0"] }
  ingress { from_port=443 to_port=443 protocol="tcp" cidr_blocks=["0.0.0.0/0"] }
  egress  { from_port=0 to_port=0 protocol="-1" cidr_blocks=["0.0.0.0/0"] }
}

resource "aws_security_group" "ecs" {
  name   = "${local.name}-ecs"
  vpc_id = module.vpc.vpc_id
  ingress { from_port=0 to_port=65535 protocol="tcp" security_groups=[aws_security_group.alb.id] }
  ingress { from_port=0 to_port=65535 protocol="tcp" self=true }
  egress  { from_port=0 to_port=0 protocol="-1" cidr_blocks=["0.0.0.0/0"] }
}

resource "aws_lb" "this" {
  name               = substr("${local.name}-alb",0,32)
  load_balancer_type = "application"
  subnets            = module.vpc.public_subnets
  security_groups    = [aws_security_group.alb.id]
}

resource "aws_lb_target_group" "svc" {
  for_each    = local.services
  name        = substr("${local.name}-${each.key}",0,32)
  port        = each.value.port
  protocol    = "HTTP"
  vpc_id      = module.vpc.vpc_id
  target_type = "ip"
  health_check { path = each.value.path matcher = "200-399" }
}

resource "aws_lb_listener" "http" {
  load_balancer_arn = aws_lb.this.arn
  port = 80
  protocol = "HTTP"
  default_action { type = "forward" target_group_arn = aws_lb_target_group.svc["gateway"].arn }
}

resource "aws_iam_role" "task_execution" {
  name = "${local.name}-ecs-exec"
  assume_role_policy = jsonencode({ Version="2012-10-17", Statement=[{Effect="Allow",Principal={Service="ecs-tasks.amazonaws.com"},Action="sts:AssumeRole"}] })
}
resource "aws_iam_role_policy_attachment" "task_execution" {
  role       = aws_iam_role.task_execution.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AmazonECSTaskExecutionRolePolicy"
}

resource "aws_secretsmanager_secret" "app" {
  name                    = "${local.name}/app-secrets"
  recovery_window_in_days = 0
}

resource "aws_secretsmanager_secret_version" "app" {
  secret_id     = aws_secretsmanager_secret.app.id
  secret_string = jsonencode({
    INTERNAL_SERVICE_SECRET = var.internal_service_secret
  })
}

resource "aws_iam_role_policy" "task_execution_secrets" {
  name = "${local.name}-ecs-exec-secrets"
  role = aws_iam_role.task_execution.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{ Effect = "Allow", Action = ["secretsmanager:GetSecretValue"], Resource = [aws_secretsmanager_secret.app.arn] }]
  })
}

resource "aws_iam_role" "task" {
  for_each = local.services
  name     = "${local.name}-${each.key}-task"
  assume_role_policy = jsonencode({ Version="2012-10-17", Statement=[{Effect="Allow",Principal={Service="ecs-tasks.amazonaws.com"},Action="sts:AssumeRole"}] })
}

resource "aws_iam_role_policy" "task" {
  for_each = local.services
  name     = "${local.name}-${each.key}-task-policy"
  role     = aws_iam_role.task[each.key].id
  policy = templatefile("${path.module}/../iam/${each.key}.json", {
    ACCOUNT_ID   = data.aws_caller_identity.current.account_id
    AWS_REGION   = var.aws_region
    ENVIRONMENT  = var.environment
  })
}

resource "aws_sqs_queue" "ai_dlq" { name = "${var.project}-ai-analysis-dlq" }
resource "aws_sqs_queue" "ai" {
  name = "${var.project}-ai-analysis-queue"
  redrive_policy = jsonencode({ deadLetterTargetArn = aws_sqs_queue.ai_dlq.arn, maxReceiveCount = 3 })
}
resource "aws_sqs_queue" "notif_dlq" { name = "${var.project}-notifications-dlq" }
resource "aws_sqs_queue" "notif" {
  name = "${var.project}-notifications-queue"
  redrive_policy = jsonencode({ deadLetterTargetArn = aws_sqs_queue.notif_dlq.arn, maxReceiveCount = 3 })
}
resource "aws_sqs_queue" "workflow_dlq" { name = "${var.project}-workflow-events-dlq" }
resource "aws_sqs_queue" "workflow" {
  name = "${var.project}-workflow-events-queue"
  redrive_policy = jsonencode({ deadLetterTargetArn = aws_sqs_queue.workflow_dlq.arn, maxReceiveCount = 3 })
}

resource "aws_sns_topic" "alerts" { name = "${var.project}-alerts" }

resource "aws_location_place_index" "places" {
  name      = "${var.project}-place-index"
  data_source = "Esri"
}

resource "aws_location_route_calculator" "routes" {
  name      = "${var.project}-route-calculator"
  data_source = "Esri"
}

resource "aws_s3_bucket" "attachments" { bucket = "${var.project}-${var.environment}-relief-attachments" force_destroy = true }
resource "aws_s3_bucket" "ngo_docs"     { bucket = "${var.project}-${var.environment}-ngo-documents" force_destroy = true }
resource "aws_s3_bucket" "proofs"       { bucket = "${var.project}-${var.environment}-delivery-proofs" force_destroy = true }
resource "aws_s3_bucket" "reports"      { bucket = "${var.project}-${var.environment}-audit-reports" force_destroy = true }

locals {
  buckets = {
    attachments = aws_s3_bucket.attachments.id
    ngo_docs    = aws_s3_bucket.ngo_docs.id
    proofs      = aws_s3_bucket.proofs.id
    reports     = aws_s3_bucket.reports.id
  }
}

resource "aws_s3_bucket_public_access_block" "this" {
  for_each                = local.buckets
  bucket                  = each.value
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_server_side_encryption_configuration" "this" {
  for_each = local.buckets
  bucket   = each.value
  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
    bucket_key_enabled = true
  }
}

resource "aws_s3_bucket_versioning" "this" {
  for_each = local.buckets
  bucket   = each.value
  versioning_configuration { status = "Enabled" }
}

resource "aws_s3_bucket_cors_configuration" "this" {
  for_each = local.buckets
  bucket   = each.value
  cors_rule {
    allowed_methods = ["GET", "PUT", "POST", "HEAD"]
    allowed_origins = ["*"]
    allowed_headers = ["*"]
    expose_headers  = ["ETag"]
    max_age_seconds = 3000
  }
}

resource "aws_cognito_user_pool" "this" {
  name                = "${local.name}-users"
  username_attributes = ["email"]
  auto_verified_attributes = ["email"]
  mfa_configuration   = "OFF"

  schema {
    name                = "custom:role"
    attribute_data_type = "String"
    mutable             = true
    required            = false
  }

  password_policy {
    minimum_length    = 8
    require_lowercase = true
    require_numbers   = true
    require_symbols   = false
    require_uppercase = true
  }

  verification_message_template {
    default_email_option = "CONFIRM_WITH_CODE"
    email_subject        = "Verify your WarmthOS account"
    email_message        = "Your WarmthOS verification code is {####}"
  }
}
resource "aws_cognito_user_pool_client" "web" {
  name         = "${local.name}-web"
  user_pool_id = aws_cognito_user_pool.this.id
  generate_secret = false
  explicit_auth_flows = ["ALLOW_USER_PASSWORD_AUTH","ALLOW_REFRESH_TOKEN_AUTH","ALLOW_USER_SRP_AUTH"]
}

resource "aws_ecs_task_definition" "svc" {
  for_each                 = local.services
  family                   = "${local.name}-${each.key}"
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = tostring(each.value.cpu)
  memory                   = tostring(each.value.memory)
  execution_role_arn       = aws_iam_role.task_execution.arn
  task_role_arn            = aws_iam_role.task[each.key].arn
  container_definitions = jsonencode([{
    name = each.key
    image = "${aws_ecr_repository.svc[each.key].repository_url}:latest"
    essential = true
    portMappings = [{ containerPort = each.value.port, hostPort = each.value.port, protocol = "tcp" }]
    environment = [
      {name="APP_ENV", value="aws"},
      {name="AI_MODE", value="bedrock"},
      {name="PORT", value=tostring(each.value.port)},
      {name="AWS_REGION", value=var.aws_region},
      {name="AUTH_SERVICE_URL", value="http://${aws_lb.this.dns_name}"},
      {name="RELIEF_SERVICE_URL", value="http://${aws_lb.this.dns_name}"},
      {name="AI_SERVICE_URL", value="http://${aws_lb.this.dns_name}"},
      {name="WORKFLOW_TRIGGER_MODE", value="stepfunctions"},
      {name="DDB_USERS_TABLE", value=aws_dynamodb_table.users.name},
      {name="DDB_NGOS_TABLE", value=aws_dynamodb_table.ngos.name},
      {name="DDB_VOLUNTEERS_TABLE", value=aws_dynamodb_table.volunteers.name},
      {name="DDB_REQUESTS_TABLE", value=aws_dynamodb_table.relief_requests.name},
      {name="DDB_INVENTORY_TABLE", value=aws_dynamodb_table.inventory.name},
      {name="DDB_INVENTORY_HISTORY_TABLE", value=aws_dynamodb_table.inventory_history.name},
      {name="DDB_RECOMMENDATIONS_TABLE", value=aws_dynamodb_table.recommendations.name},
      {name="DDB_ASSIGNMENTS_TABLE", value=aws_dynamodb_table.assignments.name},
      {name="DDB_AUDIT_LOGS_TABLE", value=aws_dynamodb_table.audit_logs.name},
      {name="DDB_NOTIFICATIONS_TABLE", value=aws_dynamodb_table.notifications.name},
      {name="DDB_PROCESSED_EVENTS_TABLE", value=aws_dynamodb_table.processed_events.name},
      {name="S3_ATTACHMENTS_BUCKET", value=aws_s3_bucket.attachments.bucket},
      {name="S3_NGO_DOCUMENTS_BUCKET", value=aws_s3_bucket.ngo_docs.bucket},
      {name="S3_DELIVERY_PROOFS_BUCKET", value=aws_s3_bucket.proofs.bucket},
      {name="S3_AUDIT_REPORTS_BUCKET", value=aws_s3_bucket.reports.bucket},
      {name="SQS_AI_ANALYSIS_QUEUE_URL", value=aws_sqs_queue.ai.url},
      {name="SQS_NOTIFICATIONS_QUEUE_URL", value=aws_sqs_queue.notif.url},
      {name="SQS_WORKFLOW_EVENTS_QUEUE_URL", value=aws_sqs_queue.workflow.url},
      {name="STEP_FUNCTIONS_RELIEF_ARN", value=aws_sfn_state_machine.relief.arn},
      {name="STEP_FUNCTIONS_HTTP_CONNECTION_ARN", value=aws_cloudwatch_event_connection.internal.arn},
      {name="BEDROCK_MODEL_ID", value="anthropic.claude-3-5-sonnet-20240620-v1:0"},
      {name="LOCATION_PLACE_INDEX", value=aws_location_place_index.places.name},
      {name="LOCATION_ROUTE_CALCULATOR", value=aws_location_route_calculator.routes.name},
      {name="COGNITO_USER_POOL_ID", value=aws_cognito_user_pool.this.id},
      {name="COGNITO_CLIENT_ID", value=aws_cognito_user_pool_client.web.id},
      {name="COGNITO_ISSUER", value="https://cognito-idp.${var.aws_region}.amazonaws.com/${aws_cognito_user_pool.this.id}"}
    ]
    secrets = [
      { name = "INTERNAL_SERVICE_SECRET", valueFrom = "${aws_secretsmanager_secret.app.arn}:INTERNAL_SERVICE_SECRET::" }
    ]
    logConfiguration = { logDriver="awslogs", options={ awslogs-group=aws_cloudwatch_log_group.svc[each.key].name, awslogs-region=var.aws_region, awslogs-stream-prefix="ecs" } }
  }])
}

locals {
  lb_routes = {
    "/api/auth"           = "auth"
    "/internal/auth"      = "auth"
    "/api/relief"         = "relief-core"
    "/internal/relief"    = "relief-core"
    "/api/ai"             = "ai-agent"
    "/api/admin"          = "admin-audit"
    "/internal/admin"     = "admin-audit"
    "/api/notifications"  = "notification"
  }
}

resource "aws_ecs_service" "svc" {
  for_each        = local.services
  name            = "${var.project}-${each.key}"
  cluster         = aws_ecs_cluster.this.id
  task_definition = aws_ecs_task_definition.svc[each.key].arn
  desired_count   = 1
  launch_type     = "FARGATE"

  network_configuration {
    subnets         = module.vpc.private_subnets
    security_groups = [aws_security_group.ecs.id]
  }

  load_balancer {
    target_group_arn = aws_lb_target_group.svc[each.key].arn
    container_name   = each.key
    container_port   = each.value.port
  }

  depends_on = [aws_lb_listener.http]
}

resource "aws_lb_listener_rule" "svc" {
  for_each     = local.lb_routes
  listener_arn = aws_lb_listener.http.arn
  priority     = index(keys(local.lb_routes), each.key) + 1

  action {
    type             = "forward"
    target_group_arn = aws_lb_target_group.svc[each.value].arn
  }

  condition {
    path_pattern {
      values = [each.key, "${each.key}/*"]
    }
  }
}

# ── AWS Step Functions relief workflow ────────────────────────────────────────
resource "aws_iam_role" "step_functions" {
  name = "${local.name}-step-functions"
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{ Effect = "Allow", Principal = { Service = "states.amazonaws.com" }, Action = "sts:AssumeRole" }]
  })
}

resource "aws_iam_role_policy" "step_functions" {
  name = "${local.name}-step-functions-policy"
  role = aws_iam_role.step_functions.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      { Effect = "Allow", Action = ["sqs:SendMessage"], Resource = [aws_sqs_queue.notif.arn, aws_sqs_queue.workflow.arn] },
      { Effect = "Allow", Action = ["states:InvokeHTTPEndpoint"], Resource = "*" },
      { Effect = "Allow", Action = ["events:RetrieveConnectionCredentials", "events:GetConnection"], Resource = aws_cloudwatch_event_connection.internal.arn },
      { Effect = "Allow", Action = ["secretsmanager:GetSecretValue", "secretsmanager:DescribeSecret"], Resource = aws_cloudwatch_event_connection.internal.secret_arn },
      { Effect = "Allow", Action = ["logs:CreateLogDelivery", "logs:GetLogDelivery", "logs:UpdateLogDelivery", "logs:DeleteLogDelivery", "logs:ListLogDeliveries", "logs:PutResourcePolicy", "logs:DescribeResourcePolicies", "logs:DescribeLogGroups"], Resource = "*" }
    ]
  })
}

resource "aws_cloudwatch_log_group" "step_functions" {
  name              = "/${var.project}/${var.environment}/step-functions/relief-workflow"
  retention_in_days = 14
}

resource "aws_sfn_state_machine" "relief" {
  name     = "${local.name}-relief-workflow"
  role_arn = aws_iam_role.step_functions.arn
  definition = file("${path.module}/../step-functions/relief-workflow.asl.json")

  logging_configuration {
    log_destination        = "${aws_cloudwatch_log_group.step_functions.arn}:*"
    include_execution_data = true
    level                  = "ERROR"
  }

  tracing_configuration { enabled = true }
}

# ── EventBridge connection + scheduled checks ────────────────────────────────
resource "aws_cloudwatch_event_connection" "internal" {
  name               = "${local.name}-internal"
  authorization_type = "API_KEY"
  auth_parameters {
    api_key {
      key   = "x-internal-secret"
      value = var.internal_service_secret
    }
  }
}

locals {
  scheduled_checks = {
    pending-request-sla = {
      schedule = "rate(15 minutes)"
      path     = "/internal/admin/checks/pending-sla"
      service  = "admin-audit"
    }
    expired-assignment-check = {
      schedule = "rate(30 minutes)"
      path     = "/internal/relief/checks/expired-assignments"
      service  = "relief-core"
    }
    low-inventory-check = {
      schedule = "rate(6 hours)"
      path     = "/internal/relief/checks/low-inventory"
      service  = "relief-core"
    }
  }
}

resource "aws_iam_role" "eventbridge_api_destination" {
  name = "${local.name}-eventbridge-api-destination"
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{ Effect = "Allow", Principal = { Service = "events.amazonaws.com" }, Action = "sts:AssumeRole" }]
  })
}

resource "aws_iam_role_policy" "eventbridge_api_destination" {
  name   = "${local.name}-eventbridge-api-destination"
  role   = aws_iam_role.eventbridge_api_destination.id
  policy = jsonencode({ Version = "2012-10-17", Statement = [{ Effect = "Allow", Action = ["events:InvokeApiDestination"], Resource = [for k, v in aws_cloudwatch_event_api_destination.scheduled_checks : v.arn] }] })
}

resource "aws_cloudwatch_event_api_destination" "scheduled_checks" {
  for_each                   = local.scheduled_checks
  name                       = "${local.name}-${each.key}"
  connection_arn             = aws_cloudwatch_event_connection.internal.arn
  http_method                = "POST"
  invocation_endpoint        = "http://${aws_lb.this.dns_name}${each.value.path}"
  invocation_rate_limit_per_second = 5
}

resource "aws_cloudwatch_event_rule" "scheduled_checks" {
  for_each            = local.scheduled_checks
  name                = "${local.name}-${each.key}"
  description         = each.key
  schedule_expression = each.value.schedule
  state               = "ENABLED"
}

resource "aws_cloudwatch_event_target" "scheduled_checks" {
  for_each  = local.scheduled_checks
  rule      = aws_cloudwatch_event_rule.scheduled_checks[each.key].name
  target_id = each.key
  arn       = aws_cloudwatch_event_api_destination.scheduled_checks[each.key].arn
  role_arn  = aws_iam_role.eventbridge_api_destination.arn
  input     = jsonencode({ check = each.key, service = each.value.service, path = each.value.path })
}

# Monitoring is defined as a reusable module under infra/monitoring.
module "monitoring" {
  source = "../monitoring"

  project                = var.project
  environment            = var.environment
  alb_arn_suffix         = aws_lb.this.arn_suffix
  dlq_queue_arns         = [aws_sqs_queue.ai_dlq.arn, aws_sqs_queue.notif_dlq.arn, aws_sqs_queue.workflow_dlq.arn]
  state_machine_arn      = aws_sfn_state_machine.relief.arn
  alerts_topic_arn       = aws_sns_topic.alerts.arn
  log_group_names        = [for k, v in aws_cloudwatch_log_group.svc : v.name]
}
