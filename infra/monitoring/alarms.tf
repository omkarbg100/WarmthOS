# WarmthOS CloudWatch monitoring: ALB 5xx spikes and service error logs.
variable "project" {
  type    = string
  default = "warmthos"
}

variable "environment" {
  type    = string
  default = "aws"
}

variable "alb_arn_suffix" {
  type    = string
  default = ""
}

variable "log_group_names" {
  type    = list(string)
  default = []
}

locals {
  name = "${var.project}-${var.environment}"
}

resource "aws_cloudwatch_metric_alarm" "alb_5xx" {
  alarm_name          = "${local.name}-alb-5xx-spike"
  alarm_description   = "Application Load Balancer 5xx spike"
  namespace           = "AWS/ApplicationELB"
  metric_name         = "HTTPCode_Target_5XX_Count"
  statistic           = "Sum"
  period              = 60
  evaluation_periods  = 3
  threshold           = 10
  comparison_operator = "GreaterThanOrEqualToThreshold"
  treat_missing_data  = "notBreaching"
  dimensions          = var.alb_arn_suffix == "" ? {} : { LoadBalancer = var.alb_arn_suffix }
}

resource "aws_cloudwatch_metric_alarm" "alb_elb_5xx" {
  alarm_name          = "${local.name}-alb-elb-5xx-spike"
  alarm_description   = "Application Load Balancer generated 5xx spike"
  namespace           = "AWS/ApplicationELB"
  metric_name         = "HTTPCode_ELB_5XX_Count"
  statistic           = "Sum"
  period              = 60
  evaluation_periods  = 3
  threshold           = 10
  comparison_operator = "GreaterThanOrEqualToThreshold"
  treat_missing_data  = "notBreaching"
  dimensions          = var.alb_arn_suffix == "" ? {} : { LoadBalancer = var.alb_arn_suffix }
}

resource "aws_cloudwatch_log_metric_filter" "service_errors" {
  for_each       = toset(var.log_group_names)
  name           = "${local.name}-${replace(each.value, "/", "-")}-errors"
  log_group_name = each.value
  pattern        = "ERROR"
  metric_transformation {
    name      = "ServiceErrors"
    namespace = "WarmthOS"
    value     = "1"
  }
}

resource "aws_cloudwatch_metric_alarm" "service_errors" {
  for_each            = toset(var.log_group_names)
  alarm_name          = "${local.name}-${replace(each.value, "/", "-")}-errors"
  namespace           = "WarmthOS"
  metric_name         = "ServiceErrors"
  statistic           = "Sum"
  period              = 300
  evaluation_periods  = 1
  threshold           = 10
  comparison_operator = "GreaterThanOrEqualToThreshold"
  treat_missing_data  = "notBreaching"
  dimensions          = { LogGroupName = each.value }
}
