import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import jwt from 'jsonwebtoken';
import jwksClient from 'jwks-rsa';
import { config } from '../config';

const client = jwksClient({
  jwksUri: `https://cognito-idp.${config.cognito.region}.amazonaws.com/${config.cognito.userPoolId}/.well-known/jwks.json`,
  cache: true,
  rateLimit: true,
});

function getKey(header: jwt.JwtHeader): Promise<string> {
  return new Promise((resolve, reject) => {
    client.getSigningKey(header.kid, (err, key) => {
      if (err || !key) return reject(err ?? new Error('No key'));
      resolve(key.getPublicKey());
    });
  });
}

export async function cognitoAuthHook(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const authHeader = request.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) {
    return reply.code(401).send({ error: 'Unauthorized' });
  }

  const token = authHeader.slice(7);
  try {
    const decoded = await new Promise<jwt.JwtPayload>((resolve, reject) => {
      jwt.verify(token, async (header, callback) => {
        try {
          const key = await getKey(header);
          callback(null, key);
        } catch (e) {
          callback(e as Error);
        }
      }, { algorithms: ['RS256'] }, (err, result) => {
        if (err || !result || typeof result === 'string') return reject(err ?? new Error('Invalid token'));
        resolve(result as jwt.JwtPayload);
      });
    });
    (request as unknown as { userId: string }).userId = decoded.sub as string;
  } catch {
    return reply.code(401).send({ error: 'Unauthorized' });
  }
}
