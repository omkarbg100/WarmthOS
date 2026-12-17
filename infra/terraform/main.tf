terraform {
  required_version = ">= 1.6.0"
  required_providers {
    aws = { source = "hashicorp/aws", version = "~> 5.0" }
  }
}

provider "aws" {
  region = var.aws_region
}

locals {
  name = "${var.project}-${var.environment}"
  services = {
    gateway      = { port = 3000, cpu = 256, memory = 512, path = "/health" }
    auth         = { port = 3001, cpu = 256, memory = 512, path = "/health" }
    relief-core  = { port = 3002, cpu = 256, memory = 512, path = "/health" }
    ai-agent     = { port = 3003, cpu = 512, memory = 1024, path = "/health" }
    admin-audit  = { port = 3004, cpu = 256, memory = 512, path = "/health" }
    notification = { port = 3005, cpu = 256, memory = 512, path = "/health" }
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

resource "aws_iam_role" "task" {
  name = "${local.name}-ecs-task"
  assume_role_policy = jsonencode({ Version="2012-10-17", Statement=[{Effect="Allow",Principal={Service="ecs-tasks.amazonaws.com"},Action="sts:AssumeRole"}] })
}

resource "aws_iam_role_policy" "task" {
  name = "${local.name}-task-policy"
  role = aws_iam_role.task.id
  policy = jsonencode({ Version="2012-10-17", Statement=[
    {Effect="Allow", Action=["dynamodb:*"], Resource="*"},
    {Effect="Allow", Action=["s3:*"], Resource="*"},
    {Effect="Allow", Action=["sqs:*"], Resource="*"},
    {Effect="Allow", Action=["sns:*"], Resource="*"},
    {Effect="Allow", Action=["states:*"], Resource="*"},
    {Effect="Allow", Action=["bedrock:InvokeModel","bedrock:InvokeModelWithResponseStream"], Resource="*"},
    {Effect="Allow", Action=["geo:*"], Resource="*"},
    {Effect="Allow", Action=["secretsmanager:GetSecretValue"], Resource="*"},
    {Effect="Allow", Action=["logs:*","cloudwatch:*","xray:*"], Resource="*"}
  ]})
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

resource "aws_s3_bucket" "attachments" { bucket = "${var.project}-${var.environment}-relief-attachments" force_destroy = true }
resource "aws_s3_bucket" "ngo_docs"     { bucket = "${var.project}-${var.environment}-ngo-documents" force_destroy = true }
resource "aws_s3_bucket" "proofs"       { bucket = "${var.project}-${var.environment}-delivery-proofs" force_destroy = true }
resource "aws_s3_bucket" "reports"      { bucket = "${var.project}-${var.environment}-audit-reports" force_destroy = true }

resource "aws_cognito_user_pool" "this" { name = "${local.name}-users" }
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
  task_role_arn            = aws_iam_role.task.arn
  container_definitions = jsonencode([{
    name = each.key
    image = "${aws_ecr_repository.svc[each.key].repository_url}:latest"
    essential = true
    portMappings = [{ containerPort = each.value.port, hostPort = each.value.port, protocol = "tcp" }]
    environment = [
      {name="APP_ENV", value="aws"},
      {name="PORT", value=tostring(each.value.port)},
      {name="AWS_REGION", value=var.aws_region},
      {name="AUTH_SERVICE_URL", value="http://${aws_lb.this.dns_name}"},
      {name="RELIEF_SERVICE_URL", value="http://${aws_lb.this.dns_name}"},
      {name="AI_SERVICE_URL", value="http://${aws_lb.this.dns_name}"},
      {name="SQS_AI_ANALYSIS_QUEUE_URL", value=aws_sqs_queue.ai.url},
      {name="SQS_NOTIFICATIONS_QUEUE_URL", value=aws_sqs_queue.notif.url},
      {name="SQS_WORKFLOW_EVENTS_QUEUE_URL", value=aws_sqs_queue.workflow.url},
      {name="SNS_ALERTS_TOPIC_ARN", value=aws_sns_topic.alerts.arn},
      {name="COGNITO_USER_POOL_ID", value=aws_cognito_user_pool.this.id},
      {name="COGNITO_CLIENT_ID", value=aws_cognito_user_pool_client.web.id},
      {name="COGNITO_ISSUER", value="https://cognito-idp.${var.aws_region}.amazonaws.com/${aws_cognito_user_pool.this.id}"}
    ]
    logConfiguration = { logDriver="awslogs", options={ awslogs-group=aws_cloudwatch_log_group.svc[each.key].name, awslogs-region=var.aws_region, awslogs-stream-prefix="ecs" } }
  }])
}

resource "aws_ecs_service" "svc" {
  for_each        = local.services
  nam
