import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { S3Client } from '@aws-sdk/client-s3';
import { SQSClient } from '@aws-sdk/client-sqs';
import { LocationClient } from '@aws-sdk/client-location';

export function awsClientConfig(config, { publicEndpoint = false } = {}) {
  const base = { region: config.awsRegion };
  const endpoint = publicEndpoint ? config.s3PublicEndpoint : config.awsEndpoint;
  if (endpoint) {
    base.endpoint = endpoint;
    base.forcePathStyle = true;
    base.credentials = {
      accessKeyId: process.env.AWS_ACCESS_KEY_ID || 'test',
      secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY || 'test',
    };
  }
  return base;
}

export function createDocumentClient(config) {
  return DynamoDBDocumentClient.from(new DynamoDBClient(awsClientConfig(config)), {
    marshallOptions: { removeUndefinedValues: true },
  });
}

export function createS3Client(config, opts) {
  return new S3Client({ ...awsClientConfig(config, opts), requestChecksumCalculation: 'WHEN_REQUIRED' });
}

export function createSqsClient(config) {
  return new SQSClient(awsClientConfig(config));
}

export function createLocationClient(config) {
  return new LocationClient(awsClientConfig(config));
}
