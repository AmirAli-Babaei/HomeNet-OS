'use strict';
const catalog = require('./catalog.cjs');
const fixtures = require('./mock-fixtures.cjs');
// Synthetic LAB_ONLY transport backed by mock-fixtures.cjs. Every fixture
// entry carries liveApproved:false; serving a fixture never approves a
// live call, and export actions (logs/backup) have null fixture data.
function mockTransport({endpoint, method, token}) {
  const id = Object.keys(catalog).find(k => catalog[k].endpoint === endpoint && catalog[k].method === method);
  if (id === 'login') return {status: 200, body: {code: 200, data: structuredClone(fixtures.login.data)}};
  if (token !== 'synthetic-session') return {status: 401, body: null};
  if (!id || !Object.hasOwn(fixtures, id) || fixtures[id].data === null) return {status: 404, body: null};
  return {status: 200, body: {code: 200, data: structuredClone(fixtures[id].data)}};
}
module.exports = mockTransport;
module.exports.fixtures = fixtures;
