import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { SNSClient } from '@aws-sdk/client-sns';
import { SQSClient } from '@aws-sdk/client-sqs';
function cfg(config){ const base={region:config.awsRegion}; if(config.awsEndpoint){ base.endpoint=config.awsEndpoint; base.forcePathStyle=true; base.credentials={accessKeyId:process.env.AWS_ACCESS_KEY_ID||'test',secretAccessKey:process.env.AWS_SECRET_ACCESS_KEY||'test'}; } return base; }
export const createDocumentClient=(config)=>DynamoDBDocumentClient.from(new DynamoDBClient(cfg(config)),{marshallOptions:{removeUndefinedValues:true}});
export const createSnsClient=(config)=>new SNSClient(cfg(config));
export const createSqsClient=(config)=>new SQSClient(cfg(config));
