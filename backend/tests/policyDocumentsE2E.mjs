import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import {
  listPolicies,
  createPolicy,
  savePolicy,
  resetPolicy,
  getPublicPolicy,
  listPublicPolicies,
} from '../src/modules/admin/controllers/policy.controller.js';

let passed = 0;
let failed = 0;
const check = (name, ok) => {
  if (ok) {
    passed++;
    console.log(`PASS: ${name}`);
  } else {
    failed++;
    console.error(`FAIL: ${name}`);
  }
};

const call = (handler, req = {}) =>
  new Promise((resolve) => {
    const res = {
      code: 200,
      set() {},
      status(c) {
        this.code = c;
        return this;
      },
      json(body) {
        resolve({ status: this.code, body });
      },
    };
    handler(req, res, (err) => resolve({ status: err.statusCode || 500, body: { message: err.message } }));
  });

const server = await MongoMemoryServer.create();
await mongoose.connect(server.getUri(), { dbName: 'policies_e2e' });

try {
  const policy = await call(getPublicPolicy, { params: { slug: 'vendor-payout' } });
  check('Separate Vendor Payout Policy contains IST cutoff and confirmation rules',
    policy.status === 200 && policy.body.data.group === 'Vendors' &&
    ['72 hours', '10 January', 'IST', 'QMF', 'confirmed'].every(term => JSON.stringify(policy.body.data.sections).includes(term)));

  // 1. Built-in list includes vendor-* policies
  const list1 = await call(listPolicies, {});
  const slugs1 = (list1.body.data || []).map((d) => d.slug);
  check(
    'Built-in policies include vendor-terms, vendor-onboarding, vendor-qmf-billing, vendor-return-payout',
    ['vendor-terms', 'vendor-onboarding', 'vendor-qmf-billing', 'vendor-return-payout'].every((s) =>
      slugs1.includes(s)
    )
  );

  // 2. Create custom Vendor policy with empty body (client can fill later)
  const created = await call(createPolicy, {
    body: { title: 'Vendor SLA Policy', group: 'Vendors', body: '' },
  });
  check(
    'createPolicy creates custom policy under Vendors with placeholder body',
    created.status === 201 &&
      created.body.data.slug === 'vendor-sla-policy' &&
      created.body.data.isCustom === true &&
      created.body.data.group === 'Vendors'
  );

  // 3. Duplicate slug rejected
  const dup = await call(createPolicy, {
    body: { title: 'Vendor SLA Policy', group: 'Vendors' },
  });
  check('Duplicate custom policy slug rejected with 409', dup.status === 409);

  // 4. Edit custom policy & public fetch
  const saved = await call(savePolicy, {
    params: { slug: 'vendor-sla-policy' },
    body: { title: 'Vendor SLA Policy v2', body: '## SLA\n- Dispatch within 24 hours.' },
  });
  check('savePolicy updates custom policy', saved.status === 200 && saved.body.data.title === 'Vendor SLA Policy v2');

  const pub = await call(getPublicPolicy, { params: { slug: 'vendor-sla-policy' } });
  check(
    'getPublicPolicy returns parsed sections for custom policy',
    pub.status === 200 &&
      pub.body.data.title === 'Vendor SLA Policy v2' &&
      pub.body.data.sections?.[0]?.heading === 'SLA'
  );

  const pubList = await call(listPublicPolicies, { query: { group: 'Vendors' } });
  check(
    'listPublicPolicies filters by group=Vendors',
    pubList.status === 200 && pubList.body.data.some((p) => p.slug === 'vendor-sla-policy')
  );

  // 5. Delete custom policy
  const del = await call(resetPolicy, { params: { slug: 'vendor-sla-policy' } });
  check('resetPolicy deletes custom policy', del.status === 200 && del.body.data.deleted === true);

  console.log(`\nPolicies E2E Summary: ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exitCode = 1;
} finally {
  await mongoose.disconnect();
  await server.stop();
}
