# WarmthOS Terraform (AWS mode)

This is the deploy-ready AWS baseline for WarmthOS. It provisions:
- VPC, ALB, ECS Fargate cluster/services (gateway, auth, relief-core, ai-agent, admin-audit, notification)
- ECR repos, CloudWatch log groups
- SQS queues + DLQs, SNS topic
- S3 buckets (attachments, ngo docs, delivery proofs, audit reports)
- Cognito user pool + web client
- IAM task execution/task roles

## Usage
```bash
cd infra/terraform
terraform init
terraform fmt -check
terraform validate
terraform plan -out tfplan
terraform apply tfplan
```

Then copy `.env.aws.example` to `.env`, fill values from `terraform output`, build/push images to ECR, and let the GitHub Actions `deploy.yml` roll ECS services.

Notes:
- This baseline uses the ALB for routing; for production split listeners/rules per service or add service discovery.
- Add DynamoDB tables, Step Functions state machine, EventBridge rules, ElastiCache, Secrets Manager rotation, and WAF hardening as the next infra hardening pass (schemas already match the app/localstack bootstrap).
