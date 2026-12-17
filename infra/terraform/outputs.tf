output "alb_dns_name" { value = aws_lb.this.dns_name }
output "ecr_repositories" { value = { for k, v in aws_ecr_repository.svc : k => v.repository_url } }
output "cognito_user_pool_id" { value = aws_cognito_user_pool.this.id }
output "cognito_client_id" { value = aws_cognito_user_pool_client.web.id }
output "sqs_ai_analysis_queue_url" { value = aws_sqs_queue.ai.url }
output "sqs_notifications_queue_url" { value = aws_sqs_queue.notif.url }
output "sqs_workflow_events_queue_url" { value = aws_sqs_queue.workflow.url }
output "sns_alerts_topic_arn" { value = aws_sns_topic.alerts.arn }
output "step_functions_relief_arn" { value = aws_sfn_state_machine.relief.arn }
output "app_secrets_arn" { value = aws_secretsmanager_secret.app.arn }
