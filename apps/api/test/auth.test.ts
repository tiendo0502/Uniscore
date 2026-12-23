import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { verifyAccessToken } from '../src/auth.ts';

const TEAM = 'team.cloudflareaccess.com';
const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
const realFetch = globalThis.fetch;
let keys: CryptoKeyPair;

before(async () => {
  const algorithm = { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' };
  keys = (await crypto.subtle.generateKey(algorithm, true, ['sign', 'verify'])) as CryptoKeyPair;
  const jwk = { ...(await crypto.subtle.exportKey('jwk', keys.publicKey)), kid: 'k1' };
  globalThis.fetch = async (url) => {
    assert.equal(String(url), 'https://' + TEAM + '/cdn-cgi/access/certs');
    return Response.json({ keys: [jwk] });
  };
});
after(() => { globalThis.fetch = realFetch; });

async function token(claims: object = {}, header: object = {}): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const content = encode({ alg: 'RS256', kid: 'k1', ...header }) + '.' +
    encode({ aud: ['app'], iss: 'https://' + TEAM, exp: now + 60, nbf: now, email: 'Admin@Example.com', ...claims });
  const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', keys.privateKey, new TextEncoder().encode(content));
  return content + '.' + Buffer.from(signature).toString('base64url');
}
const verify = (value: string) => verifyAccessToken(value, TEAM, 'app');

test('chấp nhận token hợp lệ', async () => {
  assert.equal(await verify(await token()), 'admin@example.com');
});

test('từ chối token sai chữ ký, hết hạn, sai ứng dụng, sai nơi phát hành, sai thuật toán', async () => {
  const [header, , signature] = (await token()).split('.');
  const bad = [
    header + '.' + encode({ aud: ['app'], iss: 'https://' + TEAM, exp: 9e9, email: 'x@example.com' }) + '.' + signature,
    await token({ exp: 1 }),
    await token({ aud: ['khac'] }),
    await token({ iss: 'https://evil.example' }),
    await token({}, { alg: 'none' }),
    await token({}, { kid: 'k2' }),
    'abc', 'a.b.c',
  ];
  for (const value of bad) await assert.rejects(verify(value), { status: 401 });
});
