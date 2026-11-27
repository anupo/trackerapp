import { generateKeyPairSync, createSign } from 'node:crypto';

export function makeKey(kid) {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  return { kid, privateKey, jwk: { ...publicKey.export({ format: 'jwk' }), kid, alg: 'RS256', use: 'sig' } };
}

export function signToken(key, claims, header = {}) {
  const enc = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const h = enc({ alg: 'RS256', kid: key.kid, ...header });
  const p = enc(claims);
  const sig = createSign('RSA-SHA256').update(`${h}.${p}`).sign(key.privateKey).toString('base64url');
  return `${h}.${p}.${sig}`;
}

export const inOneHour = () => Math.floor(Date.now() / 1000) + 3600;
