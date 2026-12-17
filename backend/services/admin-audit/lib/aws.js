import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { S3Client } from '@aws-sdk/client-s3';
import { SQSClient } from '@aws-sdk/client-sqs';
import { SFNClient } from '@aws-sdk/client-sfn';
function cfg(config, { publicEndpoint = false } = {}) {
  const base = { region: config.awsRegion };
  const endpoint = publicEndpoint ? config.s3PublicEndpoint : config.awsEndpoint;
  if (endpoint) { base.endpoint = endpoint; base.forcePathStyle = true; base.credentials = { accessKeyId: process.env.AWS_ACCESS_KEY_ID || 'test', secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY || 'test' }; }
  return base;
}
export const createDocumentClient = (config) => DynamoDBDocumentClient.from(new DynamoDBClient(cfg(config)), { marshallOptions: { removeUndefinedValues: true } });
export const createS3Client = (config, opts) => new S3Client({ ...cfg(config, opts), requestChecksumCalculation: 'WHEN_REQUIRED' });
export const createSqsClient = (config) => new SQSClient(cfg(config));
export const createSfnClient = (config) => new SFNClient(cfg(config));
