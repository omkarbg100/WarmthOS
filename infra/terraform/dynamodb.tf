# WarmthOS DynamoDB tables + GSIs (matches app repositories and LocalStack bootstrap).

resource "aws_dynamodb_table" "users" {
  name         = "${var.project}-users"
  billing_mode = "PAY_PER_REQUEST"

  server_side_encryption {
    enabled = true
  }

  point_in_time_recovery {
    enabled = true
  }
  hash_key     = "userId"

  attribute {
    name = "userId"
    type = "S"
  }
  attribute {
    name = "email"
    type = "S"
  }

  global_secondary_index {
    name            = "email-index"
    hash_key        = "email"
    projection_type = "ALL"
  }
}

resource "aws_dynamodb_table" "ngos" {
  name         = "${var.project}-ngos"
  billing_mode = "PAY_PER_REQUEST"

  server_side_encryption {
    enabled = true
  }

  point_in_time_recovery {
    enabled = true
  }
  hash_key     = "ngoId"

  attribute {
    name = "ngoId"
    type = "S"
  }
  attribute {
    name = "region"
    type = "S"
  }
  attribute {
    name = "verificationStatus"
    type = "S"
  }

  global_secondary_index {
    name            = "region-status-index"
    hash_key        = "region"
    range_key       = "verificationStatus"
    projection_type = "ALL"
  }
}

resource "aws_dynamodb_table" "volunteers" {
  name         = "${var.project}-volunteers"
  billing_mode = "PAY_PER_REQUEST"

  server_side_encryption {
    enabled = true
  }

  point_in_time_recovery {
    enabled = true
  }
  hash_key     = "volunteerId"

  attribute {
    name = "volunteerId"
    type = "S"
  }
  attribute {
    name = "region"
    type = "S"
  }
  attribute {
    name = "availability"
    type = "S"
  }

  global_secondary_index {
    name            = "region-availability-index"
    hash_key        = "region"
    range_key       = "availability"
    projection_type = "ALL"
  }
}

resource "aws_dynamodb_table" "relief_requests" {
  name         = "${var.project}-relief-requests"
  billing_mode = "PAY_PER_REQUEST"

  server_side_encryption {
    enabled = true
  }

  point_in_time_recovery {
    enabled = true
  }
  hash_key     = "requestId"

  attribute {
    name = "requestId"
    type = "S"
  }
  attribute {
    name = "citizenId"
    type = "S"
  }
  attribute {
    name = "createdAt"
    type = "S"
  }
  attribute {
    name = "region"
    type = "S"
  }
  attribute {
    name = "status"
    type = "S"
  }
  attribute {
    name = "priorityScore"
    type = "N"
  }

  global_secondary_index {
    name            = "citizenId-createdAt-index"
    hash_key        = "citizenId"
    range_key       = "createdAt"
    projection_type = "ALL"
  }

  global_secondary_index {
    name            = "region-status-index"
    hash_key        = "region"
    range_key       = "status"
    projection_type = "ALL"
  }

  global_secondary_index {
    name            = "status-priority-index"
    hash_key        = "status"
    range_key       = "priorityScore"
    projection_type = "ALL"
  }
}

resource "aws_dynamodb_table" "inventory" {
  name         = "${var.project}-inventory"
  billing_mode = "PAY_PER_REQUEST"

  server_side_encryption {
    enabled = true
  }

  point_in_time_recovery {
    enabled = true
  }
  hash_key     = "ngoId"
  range_key    = "category"

  attribute {
    name = "ngoId"
    type = "S"
  }
  attribute {
    name = "category"
    type = "S"
  }
}

resource "aws_dynamodb_table" "inventory_history" {
  name         = "${var.project}-inventory-history"
  billing_mode = "PAY_PER_REQUEST"

  server_side_encryption {
    enabled = true
  }

  point_in_time_recovery {
    enabled = true
  }
  hash_key     = "ngoId"
  range_key    = "historyId"

  attribute {
    name = "ngoId"
    type = "S"
  }
  attribute {
    name = "historyId"
    type = "S"
  }
}

resource "aws_dynamodb_table" "recommendations" {
  name         = "${var.project}-recommendations"
  billing_mode = "PAY_PER_REQUEST"

  server_side_encryption {
    enabled = true
  }

  point_in_time_recovery {
    enabled = true
  }
  hash_key     = "requestId"
  range_key    = "ngoId"

  attribute {
    name = "requestId"
    type = "S"
  }
  attribute {
    name = "ngoId"
    type = "S"
  }
  attribute {
    name = "status"
    type = "S"
  }

  global_secondary_index {
    name            = "ngoId-status-index"
    hash_key        = "ngoId"
    range_key       = "status"
    projection_type = "ALL"
  }
}

resource "aws_dynamodb_table" "assignments" {
  name         = "${var.project}-assignments"
  billing_mode = "PAY_PER_REQUEST"

  server_side_encryption {
    enabled = true
  }

  point_in_time_recovery {
    enabled = true
  }
  hash_key     = "assignmentId"

  attribute {
    name = "assignmentId"
    type = "S"
  }
  attribute {
    name = "volunteerId"
    type = "S"
  }
  attribute {
    name = "status"
    type = "S"
  }
  attribute {
    name = "createdAt"
    type = "S"
  }

  global_secondary_index {
    name            = "volunteerId-status-index"
    hash_key        = "volunteerId"
    range_key       = "status"
    projection_type = "ALL"
  }

  global_secondary_index {
    name            = "status-createdAt-index"
    hash_key        = "status"
    range_key       = "createdAt"
    projection_type = "ALL"
  }
}

resource "aws_dynamodb_table" "audit_logs" {
  name         = "${var.project}-audit-logs"
  billing_mode = "PAY_PER_REQUEST"

  server_side_encryption {
    enabled = true
  }

  point_in_time_recovery {
    enabled = true
  }
  hash_key     = "auditId"

  attribute {
    name = "auditId"
    type = "S"
  }
  attribute {
    name = "actorId"
    type = "S"
  }
  attribute {
    name = "entityId"
    type = "S"
  }
  attribute {
    name = "createdAt"
    type = "S"
  }

  global_secondary_index {
    name            = "actorId-createdAt-index"
    hash_key        = "actorId"
    range_key       = "createdAt"
    projection_type = "ALL"
  }

  global_secondary_index {
    name            = "entityId-createdAt-index"
    hash_key        = "entityId"
    range_key       = "createdAt"
    projection_type = "ALL"
  }
}

resource "aws_dynamodb_table" "notifications" {
  name         = "${var.project}-notifications"
  billing_mode = "PAY_PER_REQUEST"

  server_side_encryption {
    enabled = true
  }

  point_in_time_recovery {
    enabled = true
  }
  hash_key     = "recipientId"
  range_key    = "notificationId"

  attribute {
    name = "recipientId"
    type = "S"
  }
  attribute {
    name = "notificationId"
    type = "S"
  }
}

resource "aws_dynamodb_table" "processed_events" {
  name         = "${var.project}-processed-events"
  billing_mode = "PAY_PER_REQUEST"

  server_side_encryption {
    enabled = true
  }

  point_in_time_recovery {
    enabled = true
  }
  hash_key     = "eventId"

  attribute {
    name = "eventId"
    type = "S"
  }

  ttl {
    attribute_name = "expiresAt"
    enabled        = true
  }
}
