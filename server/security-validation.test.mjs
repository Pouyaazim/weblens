import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isPublicIPv4, probeUrl } from './seo-probe.mjs';

test('pins only the approved resolution and never dispatches the next blocked hop', async () => {
  const requests = [];
  const addresses = ['93.184.215.14', '127.0.0.1'];
  await assert.rejects(probeUrl('https://example.test/', {
    resolve: async () => [addresses.shift()],
    request: async (target, approvedAddress) => {
      requests.push([target.pathname, approvedAddress]);
      return { status: 302, location: '/next', robots: null };
    },
  }), /address-disallowed/);
  assert.deepEqual(requests, [['/', '93.184.215.14']]);
});

test('does not dispatch private or infrastructure resolutions', async () => {
  for (const address of ['10.0.0.1', '127.0.0.1', '169.254.1.1', '168.63.129.16']) {
    assert.equal(isPublicIPv4(address), false);
    await assert.rejects(probeUrl('https://example.test/', {
      resolve: async () => [address],
      request: () => assert.fail('Unexpected outbound transport'),
    }), /address-disallowed/);
  }
});
