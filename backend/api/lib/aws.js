import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { S3Client } from '@aws-sdk/client-s3';
import { LocationClient } from '@aws-sdk/client-location';

function baseAwsOptions(config) {
  const options = { region: config.awsRegion };
  if (config.awsEndpoint) {
    options.endpoint = config.awsEndpoint;
    options.credentials = {
      accessKeyId: process.env.AWS_ACCESS_KEY_ID || 'test',
      secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY || 'test',
    };
  }
  return options;
}

export function createDocumentClient(config) {
  const client = new DynamoDBClient(baseAwsOptions(config));
  return DynamoDBDocumentClient.from(client, {
    marshallOptions: { removeUndefinedValues: true, convertEmptyValues: false },
    unmarshallOptions: { wrapNumbers: false },
  });
}

export function createS3Client(config, { publicEndpoint = false } = {}) {
  const options = baseAwsOptions(config);
  const endpoint = publicEndpoint && config.s3PublicEndpoint ? config.s3PublicEndpoint : config.awsEndpoint;
  if (endpoint) {
    options.endpoint = endpoint;
    options.forcePathStyle = true;
  }
  options.requestChecksumCalculation = 'WHEN_REQUIRED';
  return new S3Client(options);
}

export function createLocationClient(config) {
  if (config.isLocal || !config.locationPlaceIndex) return null;
  return new LocationClient(baseAwsOptions(config));
}
