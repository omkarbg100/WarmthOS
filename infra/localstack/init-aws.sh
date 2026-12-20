#!/usr/bin/env bash
set -euo pipefail

ENDPOINT="${AWS_ENDPOINT_URL:-http://localstack:4566}"
REGION="${AWS_REGION:-us-east-1}"

echo "Initializing WarmthOS LocalStack resources at $ENDPOINT ($REGION)..."

aws_cmd() {
  aws --endpoint-url="$ENDPOINT" --region="$REGION" "$@"
}

CORS_CONFIG='{"CORSRules":[{"AllowedOrigins":["*"],"AllowedMethods":["GET","PUT","POST","HEAD"],"AllowedHeaders":["*"],"ExposeHeaders":["ETag"],"MaxAgeSeconds":3000}]}'
S3_BUCKET="warmthos-storage"

aws_cmd s3 mb "s3://$S3_BUCKET" >/dev/null 2>&1 || true
aws_cmd s3api put-bucket-cors --bucket "$S3_BUCKET" --cors-configuration "$CORS_CONFIG" >/dev/null || true
echo "Configured S3 bucket $S3_BUCKET"

aws_cmd secretsmanager create-secret \
  --name "warmthos/local/app-secrets" \
  --secret-string "{\"JWT_SECRET\":\"${JWT_SECRET:-}\",\"INTERNAL_SERVICE_SECRET\":\"${INTERNAL_SERVICE_SECRET:-}\"}" \
  >/dev/null 2>&1 || true
echo "Configured Secrets Manager secret warmthos/local/app-secrets"

table_exists() {
  aws_cmd dynamodb describe-table --table-name "$1" >/dev/null 2>&1
}

create_table() {
  local name="$1"
  shift
  if table_exists "$name"; then
    echo "DynamoDB table $name already exists"
    return 0
  fi
  aws_cmd dynamodb create-table --table-name "$name" "$@" --billing-mode PAY_PER_REQUEST >/dev/null
  aws_cmd dynamodb wait table-exists --table-name "$name"
  echo "Created DynamoDB table $name"
}

create_table warmthos-users \
  --attribute-definitions AttributeName=userId,AttributeType=S AttributeName=email,AttributeType=S \
  --key-schema AttributeName=userId,KeyType=HASH \
  --global-secondary-indexes '[{"IndexName":"email-index","KeySchema":[{"AttributeName":"email","KeyType":"HASH"}],"Projection":{"ProjectionType":"ALL"}}]'

create_table warmthos-ngos \
  --attribute-definitions AttributeName=ngoId,AttributeType=S AttributeName=region,AttributeType=S AttributeName=verificationStatus,AttributeType=S \
  --key-schema AttributeName=ngoId,KeyType=HASH \
  --global-secondary-indexes '[{"IndexName":"region-status-index","KeySchema":[{"AttributeName":"region","KeyType":"HASH"},{"AttributeName":"verificationStatus","KeyType":"RANGE"}],"Projection":{"ProjectionType":"ALL"}}]'

create_table warmthos-volunteers \
  --attribute-definitions AttributeName=volunteerId,AttributeType=S AttributeName=region,AttributeType=S AttributeName=availability,AttributeType=S \
  --key-schema AttributeName=volunteerId,KeyType=HASH \
  --global-secondary-indexes '[{"IndexName":"region-availability-index","KeySchema":[{"AttributeName":"region","KeyType":"HASH"},{"AttributeName":"availability","KeyType":"RANGE"}],"Projection":{"ProjectionType":"ALL"}}]'

create_table warmthos-relief-requests \
  --attribute-definitions AttributeName=requestId,AttributeType=S AttributeName=citizenId,AttributeType=S AttributeName=createdAt,AttributeType=S AttributeName=region,AttributeType=S AttributeName=status,AttributeType=S AttributeName=priorityScore,AttributeType=N \
  --key-schema AttributeName=requestId,KeyType=HASH \
  --global-secondary-indexes '[{"IndexName":"citizenId-createdAt-index","KeySchema":[{"AttributeName":"citizenId","KeyType":"HASH"},{"AttributeName":"createdAt","KeyType":"RANGE"}],"Projection":{"ProjectionType":"ALL"}},{"IndexName":"region-status-index","KeySchema":[{"AttributeName":"region","KeyType":"HASH"},{"AttributeName":"status","KeyType":"RANGE"}],"Projection":{"ProjectionType":"ALL"}},{"IndexName":"status-priority-index","KeySchema":[{"AttributeName":"status","KeyType":"HASH"},{"AttributeName":"priorityScore","KeyType":"RANGE"}],"Projection":{"ProjectionType":"ALL"}}]'

create_table warmthos-inventory \
  --attribute-definitions AttributeName=ngoId,AttributeType=S AttributeName=category,AttributeType=S \
  --key-schema AttributeName=ngoId,KeyType=HASH AttributeName=category,KeyType=RANGE

create_table warmthos-inventory-history \
  --attribute-definitions AttributeName=ngoId,AttributeType=S AttributeName=historyId,AttributeType=S \
  --key-schema AttributeName=ngoId,KeyType=HASH AttributeName=historyId,KeyType=RANGE

create_table warmthos-recommendations \
  --attribute-definitions AttributeName=requestId,AttributeType=S AttributeName=ngoId,AttributeType=S AttributeName=status,AttributeType=S \
  --key-schema AttributeName=requestId,KeyType=HASH AttributeName=ngoId,KeyType=RANGE \
  --global-secondary-indexes '[{"IndexName":"ngoId-status-index","KeySchema":[{"AttributeName":"ngoId","KeyType":"HASH"},{"AttributeName":"status","KeyType":"RANGE"}],"Projection":{"ProjectionType":"ALL"}}]'

create_table warmthos-assignments \
  --attribute-definitions AttributeName=assignmentId,AttributeType=S AttributeName=volunteerId,AttributeType=S AttributeName=status,AttributeType=S AttributeName=createdAt,AttributeType=S \
  --key-schema AttributeName=assignmentId,KeyType=HASH \
  --global-secondary-indexes '[{"IndexName":"volunteerId-status-index","KeySchema":[{"AttributeName":"volunteerId","KeyType":"HASH"},{"AttributeName":"status","KeyType":"RANGE"}],"Projection":{"ProjectionType":"ALL"}},{"IndexName":"status-createdAt-index","KeySchema":[{"AttributeName":"status","KeyType":"HASH"},{"AttributeName":"createdAt","KeyType":"RANGE"}],"Projection":{"ProjectionType":"ALL"}}]'

create_table warmthos-audit-logs \
  --attribute-definitions AttributeName=auditId,AttributeType=S AttributeName=actorId,AttributeType=S AttributeName=entityId,AttributeType=S AttributeName=createdAt,AttributeType=S \
  --key-schema AttributeName=auditId,KeyType=HASH \
  --global-secondary-indexes '[{"IndexName":"actorId-createdAt-index","KeySchema":[{"AttributeName":"actorId","KeyType":"HASH"},{"AttributeName":"createdAt","KeyType":"RANGE"}],"Projection":{"ProjectionType":"ALL"}},{"IndexName":"entityId-createdAt-index","KeySchema":[{"AttributeName":"entityId","KeyType":"HASH"},{"AttributeName":"createdAt","KeyType":"RANGE"}],"Projection":{"ProjectionType":"ALL"}}]'

create_table warmthos-notifications \
  --attribute-definitions AttributeName=recipientId,AttributeType=S AttributeName=notificationId,AttributeType=S \
  --key-schema AttributeName=recipientId,KeyType=HASH AttributeName=notificationId,KeyType=RANGE

create_table warmthos-processed-events \
  --attribute-definitions AttributeName=eventId,AttributeType=S \
  --key-schema AttributeName=eventId,KeyType=HASH

hash_password() {
  local password="$1"
  local py
  if command -v python3 >/dev/null 2>&1; then py=python3; else py=python; fi
  "$py" - "$password" <<'PY'
import hashlib, os, sys
password = sys.argv[1]
salt = os.urandom(16).hex()
digest = hashlib.scrypt(password.encode("utf-8"), salt=salt.encode("utf-8"), n=16384, r=8, p=1, dklen=64).hex()
print(f"{salt}:{digest}")
PY
}

seed_demo_user() {
  local user_id="$1" email="$2" name="$3" role="$4" password="$5" timestamp="$6" ngo_ids_json="${7:-[]}"
  if [ -z "$password" ]; then
    echo "Skipping local demo user $email (no password configured)"
    return 0
  fi
  local password_hash
  password_hash="$(hash_password "$password")"
  aws_cmd dynamodb put-item --table-name warmthos-users --item "{
    \"userId\":{\"S\":\"$user_id\"},
    \"email\":{\"S\":\"$email\"},
    \"name\":{\"S\":\"$name\"},
    \"role\":{\"S\":\"$role\"},
    \"phone\":{\"S\":\"\"},
    \"region\":{\"S\":\"Delhi\"},
    \"ngoIds\":{\"L\":$ngo_ids_json},
    \"passwordHash\":{\"S\":\"$password_hash\"},
    \"preferences\":{\"M\":{\"inApp\":{\"BOOL\":true}}},
    \"createdAt\":{\"S\":\"$timestamp\"},
    \"updatedAt\":{\"S\":\"$timestamp\"}
  }"
}

DEMO_SEEDED_AT="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
seed_demo_user usr_demo_citizen demo.citizen@warmthos.local "Demo Citizen" CITIZEN \
  "${VITE_DEMO_CITIZEN_PASSWORD:-}" "$DEMO_SEEDED_AT"
seed_demo_user usr_demo_ngo demo.ngo@warmthos.local "Demo NGO" NGO \
  "${VITE_DEMO_NGO_PASSWORD:-}" "$DEMO_SEEDED_AT" \
  '[{"S":"ngo_demo_delhi"}]'
seed_demo_user usr_demo_volunteer demo.volunteer@warmthos.local "Demo Volunteer" VOLUNTEER \
  "${VITE_DEMO_VOLUNTEER_PASSWORD:-}" "$DEMO_SEEDED_AT"
seed_demo_user usr_demo_admin demo.admin@warmthos.local "Demo Admin" ADMIN \
  "${VITE_DEMO_ADMIN_PASSWORD:-}" "$DEMO_SEEDED_AT"
echo "Seeded local demo users"

seed_demo_ngo() {
  aws_cmd dynamodb put-item --table-name warmthos-ngos --item "{
    \"ngoId\":{\"S\":\"ngo_demo_delhi\"},
    \"ownerUserId\":{\"S\":\"usr_demo_ngo\"},
    \"name\":{\"S\":\"Demo Relief Foundation\"},
    \"region\":{\"S\":\"Delhi\"},
    \"address\":{\"S\":\"Connaught Place, New Delhi\"},
    \"latitude\":{\"N\":\"28.6139\"},
    \"longitude\":{\"N\":\"77.2090\"},
    \"coverageRadiusKm\":{\"N\":\"50\"},
    \"categories\":{\"L\":[{\"S\":\"BLANKETS\"},{\"S\":\"CLOTHES\"},{\"S\":\"FOOD\"},{\"S\":\"MEDICINES\"},{\"S\":\"SHELTER\"}]},
    \"contactEmail\":{\"S\":\"demo.ngo@warmthos.local\"},
    \"contactPhone\":{\"S\":\"+91-11-5550-0101\"},
    \"verificationStatus\":{\"S\":\"VERIFIED\"},
    \"documents\":{\"L\":[]},
    \"verifiedBy\":{\"S\":\"usr_demo_admin\"},
    \"verifiedAt\":{\"S\":\"$DEMO_SEEDED_AT\"},
    \"rejectionReason\":{\"S\":\"\"},
    \"createdAt\":{\"S\":\"$DEMO_SEEDED_AT\"},
    \"updatedAt\":{\"S\":\"$DEMO_SEEDED_AT\"}
  }" >/dev/null
}

seed_demo_volunteer() {
  aws_cmd dynamodb put-item --table-name warmthos-volunteers --item "{
    \"volunteerId\":{\"S\":\"vol_usr_demo_volunteer\"},
    \"userId\":{\"S\":\"usr_demo_volunteer\"},
    \"name\":{\"S\":\"Demo Volunteer\"},
    \"region\":{\"S\":\"Delhi\"},
    \"latitude\":{\"N\":\"28.6448\"},
    \"longitude\":{\"N\":\"77.2167\"},
    \"skills\":{\"L\":[{\"S\":\"DELIVERY\"},{\"S\":\"LOGISTICS\"}]},
    \"vehicle\":{\"S\":\"Bicycle\"},
    \"availability\":{\"S\":\"AVAILABLE\"},
    \"createdAt\":{\"S\":\"$DEMO_SEEDED_AT\"},
    \"updatedAt\":{\"S\":\"$DEMO_SEEDED_AT\"}
  }" >/dev/null
}

seed_demo_inventory() {
  local category="$1" available="$2"
  aws_cmd dynamodb put-item --table-name warmthos-inventory --item "{
    \"ngoId\":{\"S\":\"ngo_demo_delhi\"},
    \"category\":{\"S\":\"$category\"},
    \"region\":{\"S\":\"Delhi\"},
    \"availableQuantity\":{\"N\":\"$available\"},
    \"reservedQuantity\":{\"N\":\"0\"},
    \"createdAt\":{\"S\":\"$DEMO_SEEDED_AT\"},
    \"updatedAt\":{\"S\":\"$DEMO_SEEDED_AT\"}
  }" >/dev/null
}

seed_demo_pending_request() {
  aws_cmd dynamodb put-item --table-name warmthos-relief-requests --item "{
    \"requestId\":{\"S\":\"req_demo_blanket_run\"},
    \"citizenId\":{\"S\":\"usr_demo_citizen\"},
    \"citizenEmail\":{\"S\":\"demo.citizen@warmthos.local\"},
    \"citizenName\":{\"S\":\"Demo Citizen\"},
    \"contactPhone\":{\"S\":\"+91-98765-43210\"},
    \"region\":{\"S\":\"Delhi\"},
    \"assistanceType\":{\"S\":\"BLANKETS\"},
    \"quantity\":{\"N\":\"10\"},
    \"urgency\":{\"S\":\"HIGH\"},
    \"description\":{\"S\":\"Demo Blanket Run request awaiting approval and volunteer claim\"},
    \"latitude\":{\"N\":\"28.6139\"},
    \"longitude\":{\"N\":\"77.2090\"},
    \"status\":{\"S\":\"PENDING_APPROVAL\"},
    \"priorityScore\":{\"N\":\"80\"},
    \"photos\":{\"L\":[]},
    \"aiRecommendation\":{\"M\":{
      \"status\":{\"S\":\"PENDING_APPROVAL\"},
      \"assistanceType\":{\"S\":\"BLANKETS\"},
      \"urgency\":{\"S\":\"HIGH\"},
      \"priorityScore\":{\"N\":\"80\"},
      \"reasoning\":{\"S\":\"Seeded recommendation for the Blanket Run demo\"},
      \"rankedNgoIds\":{\"L\":[{\"S\":\"ngo_demo_delhi\"}]},
      \"candidateVolunteers\":{\"L\":[{\"M\":{
        \"volunteerId\":{\"S\":\"vol_usr_demo_volunteer\"},
        \"name\":{\"S\":\"Demo Volunteer\"},
        \"distanceKm\":{\"N\":\"3.5\"}
      }}]},
      \"model\":{\"S\":\"local-seed\"},
      \"analyzedAt\":{\"S\":\"$DEMO_SEEDED_AT\"}
    }},
    \"createdAt\":{\"S\":\"$DEMO_SEEDED_AT\"},
    \"updatedAt\":{\"S\":\"$DEMO_SEEDED_AT\"}
  }" >/dev/null

  aws_cmd dynamodb put-item --table-name warmthos-recommendations --item "{
    \"requestId\":{\"S\":\"req_demo_blanket_run\"},
    \"ngoId\":{\"S\":\"ngo_demo_delhi\"},
    \"rank\":{\"N\":\"1\"},
    \"distanceKm\":{\"N\":\"1.25\"},
    \"status\":{\"S\":\"PENDING_APPROVAL\"},
    \"assistanceType\":{\"S\":\"BLANKETS\"},
    \"priorityScore\":{\"N\":\"80\"},
    \"urgency\":{\"S\":\"HIGH\"},
    \"reasoning\":{\"S\":\"Seeded recommendation for the Blanket Run demo\"},
    \"createdAt\":{\"S\":\"$DEMO_SEEDED_AT\"},
    \"updatedAt\":{\"S\":\"$DEMO_SEEDED_AT\"}
  }" >/dev/null
}

seed_demo_ngo
seed_demo_volunteer
seed_demo_inventory BLANKETS 60
seed_demo_inventory CLOTHES 40
seed_demo_inventory FOOD 80
seed_demo_inventory MEDICINES 30
seed_demo_inventory SHELTER 20
seed_demo_pending_request
echo "Seeded Blanket Run demo NGO, volunteer profile, inventory, request, and recommendation"

echo "WarmthOS LocalStack initialization complete."
