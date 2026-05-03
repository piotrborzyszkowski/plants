export const config = {
  port: Number(process.env.PORT) || 3001,
  cognito: {
    userPoolId: process.env.COGNITO_USER_POOL_ID ?? '',
    region: process.env.AWS_REGION ?? 'us-east-1',
  },
  dynamodb: {
    // Entitlements are stored in the families table under ENTITLEMENT#<userId> keys.
    // This co-location is intentional: chores are family-scoped and entitlements
    // gate family features, so they share the same access patterns and billing unit.
    tableFamilies: process.env.DYNAMODB_TABLE_FAMILIES ?? 'chores-families',
    tableChores: process.env.DYNAMODB_TABLE_CHORES ?? 'chores-chores',
  },
  revenuecat: {
    webhookSecret: process.env.REVENUECAT_WEBHOOK_SECRET ?? '',
  },
};
