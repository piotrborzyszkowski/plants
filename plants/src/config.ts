export const config = {
  port: Number(process.env.PORT) || 3000,
  cognito: {
    userPoolId: process.env.COGNITO_USER_POOL_ID ?? '',
    region: process.env.AWS_REGION ?? 'us-east-1',
  },
  dynamodb: {
    tableEntitlements: process.env.DYNAMODB_TABLE_ENTITLEMENTS ?? 'plants-entitlements',
    tableAreas: process.env.DYNAMODB_TABLE_AREAS ?? 'plants-areas',
    tablePlants: process.env.DYNAMODB_TABLE_PLANTS ?? 'plants-plants',
    tableSpecies: process.env.DYNAMODB_TABLE_SPECIES ?? 'plants-species',
  },
  revenuecat: {
    webhookSecret: process.env.REVENUECAT_WEBHOOK_SECRET ?? '',
  },
  metricsApiKey: process.env.METRICS_API_KEY ?? '',
};
