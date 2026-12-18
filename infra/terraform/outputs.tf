output "alb_dns_name" { value = aws_lb.this.dns_name }
output "ecr_repositories" { value = { for k, v in aws_ecr_repository.svc : k => v.repository_url } }
output "cognito_user_pool_id" { value = aws_cognito_user_pool.this.id }
output "cognito_client_id" { value = aws_cognito_user_pool_client.web.id }
output "app_secrets_arn" { value = aws_secretsmanager_secret.app.arn }
output "frontend_bucket" { value = aws_s3_bucket.frontend.bucket }
output "cloudfront_distribution_id" { value = aws_cloudfront_distribution.frontend.id }
output "cloudfront_distribution_arn" { value = aws_cloudfront_distribution.frontend.arn }
output "cloudfront_web_acl_arn" { value = aws_wafv2_web_acl.frontend.arn }
output "frontend_url" { value = "https://${aws_cloudfront_distribution.frontend.domain_name}" }
output "api_base_url" { value = "https://${aws_cloudfront_distribution.frontend.domain_name}/api" }
