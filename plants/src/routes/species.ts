import { Router } from 'express';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, ScanCommand } from '@aws-sdk/lib-dynamodb';
import { config } from '../config';

const router = Router();
const dynamo = DynamoDBDocumentClient.from(new DynamoDBClient({}));

router.get('/', async (_req, res) => {
  const result = await dynamo.send(new ScanCommand({ TableName: config.dynamodb.tableSpecies }));
  res.json(result.Items ?? []);
});

export default router;
