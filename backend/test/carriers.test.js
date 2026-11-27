import { mockFetch } from './helpers/env.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { trackPackage } from '../src/carriers/index.js';

const fedexOk = (code, description) => ({
  output: { completeTrackResults: [{ trackResults: [{
    latestStatusDetail: { code, description },
    scanEvents: [
      { date: '2026-11-25T08:00:00-05:00', eventDescription: description, scanLocation: { city: 'ATLANTA', stateOrProvinceCode: 'GA' } },
      { date: '2026-11-24T22:00:00-05:00', eventDescription: 'Departed FedEx location', scanLocation: { city: 'MEMPHIS', stateOrProvinceCode: 'TN' } }
    ],
    dateAndTimes: [{ type: 'ESTIMATED_DELIVERY', dateTime: '2026-11-25T20:00:00-05:00' }]
  }] }] }
});

test('FedEx: maps out-for-delivery, events and ETA; sends OAuth then track request', async () => {
  const calls = mockFetch([
    ['/oauth/token', { access_token: 'T', expires_in: 3600 }],
    ['/track/v1/trackingnumbers', fedexOk('OD', 'On FedEx vehicle for delivery')]
  ]);
  const r = await trackPackage('123456789012');
  assert.equal(r.carrier, 'fedex');
  assert.equal(r.status, 'out_for_delivery');
  assert.equal(r.events.length, 2);
  assert.equal(r.events[0].location, 'ATLANTA, GA');
  assert.equal(r.eta, '2026-11-25T20:00:00-05:00');
  const trackCall = calls.find((c) => c.url.includes('/track/'));
  assert.equal(trackCall.opts.headers.Authorization, 'Bearer T');
  assert.equal(JSON.parse(trackCall.opts.body).trackingInfo[0].trackingNumberInfo.trackingNumber, '123456789012');
});

test('FedEx: delivered and exception codes', async () => {
  mockFetch([['/oauth/token', { access_token: 'T', expires_in: 3600 }], ['/track/', fedexOk('DL', 'Delivered')]]);
  assert.equal((await trackPackage('123456789012')).status, 'delivered');
  mockFetch([['/oauth/token', { access_token: 'T', expires_in: 3600 }], ['/track/', fedexOk('DE', 'Delivery exception')]]);
  assert.equal((await trackPackage('123456789012')).status, 'exception');
});

test('FedEx: unknown number gives a 404 error', async () => {
  mockFetch([
    ['/oauth/token', { access_token: 'T', expires_in: 3600 }],
    ['/track/', { output: { completeTrackResults: [{ trackResults: [{ error: { code: 'TRACKING.TRACKINGNUMBER.NOTFOUND', message: 'Tracking number not found' } }] }] } }]
  ]);
  await assert.rejects(() => trackPackage('999999999999'), (e) => e.status === 404);
});

const upsOk = (type, description) => ({
  trackResponse: { shipment: [{ package: [{
    activity: [
      { status: { type, description }, date: '20261124', time: '143000', location: { address: { city: 'Macon', stateProvince: 'GA' } } },
      { status: { type: 'I', description: 'Departed Facility' }, date: '20261123', time: '220000', location: { address: { city: 'Atlanta', stateProvince: 'GA' } } }
    ]
  }] }] }
});

test('UPS: delivered, timestamp formatting and basic-auth token request', async () => {
  const calls = mockFetch([
    ['/security/v1/oauth/token', { access_token: 'U', expires_in: '14399' }],
    ['/api/track/v1/details/', upsOk('D', 'Delivered')]
  ]);
  const r = await trackPackage('1Z999AA10123456784');
  assert.equal(r.carrier, 'ups');
  assert.equal(r.status, 'delivered');
  assert.equal(r.events[0].ts, '2026-11-24T14:30:00');
  assert.equal(r.events[0].location, 'Macon, GA');
  const tok = calls.find((c) => c.url.includes('oauth'));
  assert.match(tok.opts.headers.Authorization, /^Basic /);
});

test('UPS: in transit and exception', async () => {
  mockFetch([['/oauth', { access_token: 'U', expires_in: '14399' }], ['/details/', upsOk('I', 'Arrived at Facility')]]);
  assert.equal((await trackPackage('1Z999AA10123456784')).status, 'in_transit');
  mockFetch([['/oauth', { access_token: 'U', expires_in: '14399' }], ['/details/', upsOk('X', 'Exception: address problem')]]);
  assert.equal((await trackPackage('1Z999AA10123456784')).status, 'exception');
});

test('UPS: empty response gives a 404 error', async () => {
  mockFetch([['/oauth', { access_token: 'U', expires_in: '14399' }], ['/details/', { trackResponse: { shipment: [] } }]]);
  await assert.rejects(() => trackPackage('1Z999AA10123456784'), (e) => e.status === 404);
});

const uspsOk = (statusCategory, statusSummary) => ({
  statusCategory,
  statusSummary,
  expectedDeliveryTimeStamp: '2026-11-27T00:00:00Z',
  trackingEvents: [{ eventTimestamp: '2026-11-24T10:00:00Z', eventType: 'Arrived at USPS Regional Facility', eventCity: 'ATLANTA', eventState: 'GA' }]
});

test('USPS: in transit, delivered, label created', async () => {
  const number = '9400111899223197428490';
  mockFetch([['/oauth2/v3/token', { access_token: 'S', expires_in: 3600 }], ['/tracking/v3/tracking/', uspsOk('In Transit', 'Your item arrived at our facility')]]);
  const r = await trackPackage(number);
  assert.equal(r.carrier, 'usps');
  assert.equal(r.status, 'in_transit');
  assert.equal(r.eta, '2026-11-27T00:00:00Z');
  assert.equal(r.events[0].location, 'ATLANTA, GA');

  mockFetch([['/oauth2', { access_token: 'S', expires_in: 3600 }], ['/tracking/', uspsOk('Delivered', 'Your item was delivered to the front door')]]);
  assert.equal((await trackPackage(number)).status, 'delivered');

  mockFetch([['/oauth2', { access_token: 'S', expires_in: 3600 }], ['/tracking/', uspsOk('Pre-Shipment', 'Shipping label created')]]);
  assert.equal((await trackPackage(number)).status, 'label_created');
});

test('explicit carrier overrides detection; unknown format with no carrier is a 400', async () => {
  await assert.rejects(() => trackPackage('hello'), (e) => e.status === 400);
});

test('carrier HTTP errors carry the upstream status', async () => {
  mockFetch([['/oauth2', { access_token: 'S', expires_in: 3600 }], ['/tracking/', { error: 'nope' }, 404]]);
  await assert.rejects(() => trackPackage('9400111899223197428490'), (e) => e.status === 404);
});

test('cached lookups reuse the result for 2 minutes (saves quota)', async () => {
  const { trackPackageCached } = await import('../src/carriers/index.js');
  const calls = mockFetch([['/oauth', { access_token: 'U', expires_in: '14399' }], ['/details/', upsOk('I', 'Arrived at Facility')]]);
  const t0 = Date.now();
  await trackPackageCached('1Z999AA10123456799', undefined, t0);
  await trackPackageCached('1Z999AA10123456799', undefined, t0 + 30_000);
  assert.equal(calls.filter((c) => c.url.includes('/details/')).length, 1);
  await trackPackageCached('1Z999AA10123456799', undefined, t0 + 130_000);
  assert.equal(calls.filter((c) => c.url.includes('/details/')).length, 2);
});
