#!/usr/bin/env bash
set -euo pipefail

ENDPOINT="${AWS_ENDPOINT_URL:-http://localstack:4566}"
REGION="${AWS_REGION:-us-east-1}"

echo "Initializing WarmthOS LocalStack AWS resources at $ENDPOINT ($REGION)..."

awslocal() {
  aws --endpoint-url="$ENDPOINT" --region="$REGION" "$@"
}

# 1. SQS Queues + Dead-Letter Queues (maxReceiveCount=3)
create_queue_with_dlq() {
  local queue_name="$1"
  local dlq_name="$2"

  awslocal sqs create-queue --queue-name "$dlq_name" >/dev/null
  local dlq_url
  dlq_url=$(awslocal sqs get-queue-url --queue-name "$dlq_name" --query 'QueueUrl' --output text)
  local dlq_arn
  dlq_arn=$(awslocal sqs get-queue-attributes --queue-url "$dlq_url" --attribute-names QueueArn --query 'Attributes.QueueArn' --output text)

  local attrs
  attrs=$(cat <<EOF
{"VisibilityTimeout":"30","RedrivePolicy":"{\"deadLetterTargetArn\":\"$dlq_arn\",\"maxReceiveCount\":\"3\"}"}
EOF
)
  awslocal sqs create-queue --queue-name "$queue_name" --attributes "$attrs" >/dev/null
  echo "Created SQS queue $queue_name (DLQ: $dlq_name)"
}

create_queue_with_dlq "warmthos-ai-analysis-queue" "warmthos-ai-analysis-dlq"
create_queue_with_dlq "warmthos-notifications-queue" "warmthos-notifications-dlq"
create_queue_with_dlq "warmthos-workflow-events-queue" "warmthos-workflow-events-dlq"

# 2. SNS Topic
awslocal sns create-topic --name "warmthos-alerts" >/dev/null
echo "Created SNS topic warmthos-alerts"

# 3. S3 Buckets + CORS for browser presigned uploads
CORS_CONFIG='{"CORSRules":[{"AllowedOrigins":["*"],"AllowedMethods":["GET","PUT","POST","HEAD"],"AllowedHeaders":["*"],"ExposeHeaders":["ETag"],"MaxAgeSeconds":3000}]}'

for bucket in \
  "warmthos-relief-attachments" \
  "warmthos-ngo-documents" \
  "warmthos-delivery-proofs" \
  "warmthos-audit-reports"
do
  awslocal s3 mb "s3://$bucket" >/dev/null 2>&1 || true
  awslocal s3api put-bucket-cors --bucket "$bucket" --cors-configuration "$CORS_CONFIG" >/dev/null || true
  echo "Configured S3 bucket $bucket"
done

# 4. Secrets Manager placeholder
awslocal secretsmanager create-secret \
  --name "warmthos/local/app-secrets" \
  --secret-string '{"JWT_SECRET":"<local-jwt-secret>","INTERNAL_SERVICE_SECRET":"<local-internal-secret>"}' >/dev/null 2>&1 || true

# 5. DynamoDB Tables & GSIs
awslocal dynamodb create-table \
  --table-name warmthos-users \
  --attribute-definitions AttributeName=userId,AttributeType=S AttributeName=email,AttributeType=S \
  --key-schema AttributeName=userId,KeyType=HASH \
  --global-secondary-indexes '[{"IndexName":"email-index","KeySchema":[{"AttributeName":"email","KeyType":"HASH"}],"Projection":{"ProjectionType":"ALL"}}]' \
  --billing-mode PAY_PER_REQUEST >/dev/null 2>&1 || true

awslocal dynamodb create-table \
  --table-name warmthos-ngos \
  --attribute-definitions AttributeName=ngoId,AttributeType=S AttributeName=region,AttributeType=S AttributeName=verificationStatus,AttributeType=S \
  --key-schema AttributeName=ngoId,KeyType=HASH \
  --global-secondary-indexes '[{"IndexName":"region-status-index","KeySchema":[{"AttributeName":"region","KeyType":"HASH"},{"AttributeName":"verificationStatus","KeyType":"RANGE"}],"Projection":{"ProjectionType":"ALL"}}]' \
  --billing-mode PAY_PER_REQUEST >/dev/null 2>&1 || true

awslocal dynamodb create-table \
  --table-name warmthos-volunteers \
  --attribute-definitions AttributeName=volunteerId,AttributeType=S AttributeName=region,AttributeType=S AttributeName=availability,AttributeType=S \
  --key-schema AttributeName=volunteerId,KeyType=HASH \
  --global-secondary-indexes '[{"IndexName":"region-availability-index","KeySchema":[{"AttributeName":"region","KeyType":"HASH"},{"AttributeName":"availability","KeyType":"RANGE"}],"Projection":{"ProjectionType":"ALL"}}]' \
  --billing-mode PAY_PER_REQUEST >/dev/null 2>&1 || true

awslocal dynamodb create-table \
  --table-name warmthos-relief-requests \
  --attribute-definitions AttributeName=requestId,AttributeType=S AttributeName=citizenId,AttributeType=S AttributeName=createdAt,AttributeType=S AttributeName=region,AttributeType=S AttributeName=status,AttributeType=S AttributeName=priorityScore,AttributeType=N \
  --key-schema AttributeName=requestId,KeyType=HASH \
  --global-secondary-indexes '[{"IndexName":"citizenId-createdAt-index","KeySchema":[{"AttributeName":"citizenId","KeyType":"HASH"},{"AttributeName":"createdAt","KeyType":"RANGE"}],"Projection":{"ProjectionType":"ALL"}},{"IndexName":"region-status-index","KeySchema":[{"AttributeName":"region","KeyType":"HASH"},{"AttributeName":"status","KeyType":"RANGE"}],"Projection":{"ProjectionType":"ALL"}},{"IndexName":"status-priority-index","KeySchema":[{"AttributeName":"status","KeyType":"HASH"},{"AttributeName":"priorityScore","KeyType":"RANGE"}],"Projection":{"ProjectionType":"ALL"}}]' \
  --billing-mode PAY_PER_REQUEST >/dev/null 2>&1 || true

awslocal dynamodb create-table \
  --table-name warmthos-inventory \
  --attribute-definitions AttributeName=ngoId,AttributeType=S AttributeName=category,AttributeType=S \
  --key-schema AttributeName=ngoId,KeyType=HASH AttributeName=category,KeyType=RANGE \
  --billing-mode PAY_PER_REQUEST >/dev/null 2>&1 || true

awslocal dynamodb create-table \
  --table-name warmthos-inventory-history \
  --attribute-definitions AttributeName=ngoId,AttributeType=S AttributeName=historyId,AttributeType=S \
  --key-schema AttributeName=ngoId,KeyType=HASH AttributeName=historyId,KeyType=RANGE \
  --billing-mode PAY_PER_REQUEST >/dev/null 2>&1 || true

awslocal dynamodb create-table \
  --table-name warmthos-recommendations \
  --attribute-definitions AttributeName=requestId,AttributeType=S AttributeName=ngoId,AttributeType=S AttributeName=status,AttributeType=S \
  --key-schema AttributeName=requestId,KeyType=HASH AttributeName=ngoId,KeyType=RANGE \
  --global-secondary-indexes '[{"IndexName":"ngoId-status-index","KeySchema":[{"AttributeName":"ngoId","KeyType":"HASH"},{"AttributeName":"status","KeyType":"RANGE"}],"Projection":{"ProjectionType":"ALL"}}]' \
  --billing-mode PAY_PER_REQUEST >/dev/null 2>&1 || true

awslocal dynamodb create-table \
  --table-name warmthos-assignments \
  --attribute-definitions AttributeName=assignmentId,AttributeType=S AttributeName=volunteerId,AttributeType=S AttributeName=status,AttributeType=S AttributeName=createdAt,AttributeType=S \
  --key-schema AttributeName=assignmentId,KeyType=HASH \
  --global-secondary-indexes '[{"IndexName":"volunteerId-status-index","KeySchema":[{"AttributeName":"volunteerId","KeyType":"HASH"},{"AttributeName":"status","KeyType":"RANGE"}],"Projection":{"ProjectionType":"ALL"}},{"IndexName":"status-createdAt-index","KeySchema":[{"AttributeName":"status","KeyType":"HASH"},{"AttributeName":"createdAt","KeyType":"RANGE"}],"Projection":{"ProjectionType":"ALL"}}]' \
  --billing-mode PAY_PER_REQUEST >/dev/null 2>&1 || true

awslocal dynamodb create-table \
  --table-name warmthos-audit-logs \
  --attribute-definitions AttributeName=auditId,AttributeType=S AttributeName=actorId,AttributeType=S AttributeName=entityId,AttributeType=S AttributeName=createdAt,AttributeType=S \
  --key-schema AttributeName=auditId,KeyType=HASH \
  --global-secondary-indexes '[{"IndexName":"actorId-createdAt-index","KeySchema":[{"AttributeName":"actorId","KeyType":"HASH"},{"AttributeName":"createdAt","KeyType":"RANGE"}],"Projection":{"ProjectionType":"ALL"}},{"IndexName":"entityId-createdAt-index","KeySchema":[{"AttributeName":"entityId","KeyType":"HASH"},{"AttributeName":"createdAt","KeyType":"RANGE"}],"Projection":{"ProjectionType":"ALL"}}]' \
  --billing-mode PAY_PER_REQUEST >/dev/null 2>&1 || true

awslocal dynamodb create-table \
  --table-name warmthos-notifications \
  --attribute-definitions AttributeName=recipientId,AttributeType=S AttributeName=notificationId,AttributeType=S \
  --key-schema AttributeName=recipientId,KeyType=HASH AttributeName=notificationId,KeyType=RANGE \
  --billing-mode PAY_PER_REQUEST >/dev/null 2>&1 || true

awslocal dynamodb create-table \
  --table-name warmthos-processed-events \
  --attribute-definitions AttributeName=eventId,AttributeType=S \
  --key-schema AttributeName=eventId,KeyType=HASH \
  --billing-mode PAY_PER_REQUEST >/dev/null 2>&1 || true

echo "WarmthOS LocalStack initialization complete."
