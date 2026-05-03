import { Router } from 'express';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, QueryCommand, PutCommand, DeleteCommand } from '@aws-sdk/lib-dynamodb';
import { AuthenticatedRequest } from '../middleware/cognitoAuth';
import { config } from '../config';

const router = Router();
const dynamo = DynamoDBDocumentClient.from(new DynamoDBClient({}));

router.get('/', async (req: AuthenticatedRequest, res) => {
  const result = await dynamo.send(
    new QueryCommand({
      TableName: config.dynamodb.tableAreas,
      KeyConditionExpression: 'userId = :uid',
      ExpressionAttributeValues: { ':uid': req.userId },
    })
  );
  res.json(result.Items ?? []);
});

router.post('/', async (req: AuthenticatedRequest, res) => {
  const { id, name } = req.body;
  await dynamo.send(
    new PutCommand({
      TableName: config.dynamodb.tableAreas,
      Item: { userId: req.userId, id, name, createdAt: new Date().toISOString() },
    })
  );
  res.status(201).json({ id, name });
});

router.delete('/:id', async (req: AuthenticatedRequest, res) => {
  await dynamo.send(
    new DeleteCommand({
      TableName: config.dynamodb.tableAreas,
      Key: { userId: req.userId, id: req.params.id },
    })
  );
  res.status(204).send();
});

export default router;
