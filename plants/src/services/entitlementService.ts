import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, GetCommand, PutCommand } from '@aws-sdk/lib-dynamodb';
import { config } from '../config';

const dynamo = DynamoDBDocumentClient.from(new DynamoDBClient({}));

export interface Entitlement {
  userId: string;
  active: boolean;
  updatedAt: string;
}

export async function getEntitlement(userId: string): Promise<Entitlement | null> {
  const result = await dynamo.send(
    new GetCommand({
      TableName: config.dynamodb.tableEntitlements,
      Key: { pk: `ENTITLEMENT#${userId}` },
    })
  );
  return (result.Item as Entitlement) ?? null;
}

export async function upsertEntitlement(userId: string, active: boolean): Promise<void> {
  await dynamo.send(
    new PutCommand({
      TableName: config.dynamodb.tableEntitlements,
      Item: {
        pk: `ENTITLEMENT#${userId}`,
        userId,
        active,
        updatedAt: new Date().toISOString(),
      },
    })
  );
}
