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
      TableName: config.dynamodb.tablePlants,
      KeyConditionExpression: 'userId = :uid',
      ExpressionAttributeValues: { ':uid': req.userId },
    })
  );
  res.json(result.Items ?? []);
});

router.post('/', async (req: AuthenticatedRequest, res) => {
  const { id, name, areaId } = req.body;
  await dynamo.send(
    new PutCommand({
      TableName: config.dynamodb.tablePlants,
      Item: { userId: req.userId, id, name, areaId, createdAt: new Date().toISOString() },
    })
  );
  res.status(201).json({ id, name, areaId });
});

router.delete('/:id', async (req: AuthenticatedRequest, res) => {
  await dynamo.send(
    new DeleteCommand({
      TableName: config.dynamodb.tablePlants,
      Key: { userId: req.userId, id: req.params.id },
    })
  );
  res.status(204).send();
});

export default router;
