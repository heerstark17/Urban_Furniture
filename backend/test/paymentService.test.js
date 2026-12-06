const { test, afterEach, after } = require('node:test');
const assert = require('node:assert/strict');
process.env.DATABASE_URL ||= 'postgres://localhost/unused';
const { pool } = require('../config/db');
const model = require('../models/paymentModel');
const service = require('../services/paymentService');
const { mock } = require('node:test');
afterEach(() => mock.restoreAll());
after(() => pool.end());

const payment = { paymentNumber: 'TEST', invoiceId: 1, customerId: 1, direction: 'in', method: 'bank', amount: 0.2, status: 'draft', paymentDate: '2026-12-06' };

function database() {
  const queries = [];
  const client = { query: async sql => { queries.push(sql); return { rows: [] }; }, release: mock.fn() };
  mock.method(pool, 'connect', async () => client);
  return { client, queries };
}

for (const value of ['2026-02-30', '12/06/2026']) {
  test(`rejects invalid payment date ${value} before opening a transaction`, async () => {
    const connect = mock.method(pool, 'connect', async () => { throw new Error('Unexpected database access'); });
    await assert.rejects(service.createPayment({ ...payment, paymentDate: value }, 1), e => e.statusCode === 400);
    assert.equal(connect.mock.callCount(), 0);
  });
}
for (const value of [true, [], [1], ' ', 0.001]) {
  test(`rejects invalid payment amount ${JSON.stringify(value)}`, async () => {
    const connect = mock.method(pool, 'connect', async () => { throw new Error('Unexpected database access'); });
    await assert.rejects(service.createPayment({ ...payment, amount: value }, 1), e => e.statusCode === 400);
    assert.equal(connect.mock.callCount(), 0);
  });
}

test('accepts the exact remaining cents after a partial payment', async () => {
  const { queries } = database();
  mock.method(model, 'activeUser', async () => ({ id: 1 }));
  mock.method(model, 'getInvoiceForUpdate', async () => ({ status: 'confirmed', customer_id: 1, grand_total: '0.30' }));
  mock.method(model, 'getPostedTotalForInvoice', async () => '0.10');
  mock.method(model, 'create', async data => data);
  const result = await service.createPayment(payment, 1);
  assert.equal(result.amount, 0.2);
  assert.deepEqual(queries, ['BEGIN', 'COMMIT']);
});

test('locks payment before checking whether deletion is allowed', async () => {
  const { client, queries } = database();
  mock.method(model, 'getForUpdate', async (id, db) => {
    assert.equal(db, client);
    return { id, status: 'posted', invoice_id: 1 };
  });
  const remove = mock.method(model, 'remove', async () => { throw new Error('Must not delete'); });
  await assert.rejects(service.deletePayment(1), e => e.statusCode === 409);
  assert.equal(remove.mock.callCount(), 0);
  assert.deepEqual(queries, ['BEGIN', 'ROLLBACK']);
  assert.equal(client.release.mock.callCount(), 1);
});

test('deletes draft payment on the same locked connection', async () => {
  const { client, queries } = database();
  mock.method(model, 'getForUpdate', async () => ({ id: 1, status: 'draft', invoice_id: 1 }));
  mock.method(model, 'remove', async (id, db) => { assert.equal(db, client); return { id }; });
  assert.deepEqual(await service.deletePayment(1), { id: 1 });
  assert.deepEqual(queries, ['BEGIN', 'COMMIT']);
  assert.equal(client.release.mock.callCount(), 1);
});

test('accepts the exact remaining cents on a vendor bill', async () => {
  database();
  mock.method(model, 'activeUser', async () => ({ id: 1 }));
  mock.method(model, 'getBillForUpdate', async () => ({ status: 'confirmed', vendor_id: 2, grand_total: '0.30' }));
  mock.method(model, 'getPostedTotalForBill', async () => '0.10');
  mock.method(model, 'create', async data => data);
  const result = await service.createPayment({ ...payment, invoiceId: null, customerId: null, billId: 1, vendorId: 2, direction: 'out' }, 1);
  assert.equal(result.amount, 0.2);
  assert.equal(result.direction, 'out');
});

test('rejects overpayment and rolls back without creating a payment', async () => {
  const { queries, client } = database();
  mock.method(model, 'activeUser', async () => ({ id: 1 }));
  mock.method(model, 'getInvoiceForUpdate', async () => ({ status: 'confirmed', customer_id: 1, grand_total: '0.30' }));
  mock.method(model, 'getPostedTotalForInvoice', async () => '0.10');
  const create = mock.method(model, 'create', async () => {});
  await assert.rejects(service.createPayment({ ...payment, amount: 0.21 }, 1), /cannot exceed/);
  assert.equal(create.mock.callCount(), 0);
  assert.deepEqual(queries, ['BEGIN', 'ROLLBACK']);
  assert.equal(client.release.mock.callCount(), 1);
});

test('missing payment deletion returns 404 and releases the transaction', async () => {
  const { queries, client } = database();
  mock.method(model, 'getForUpdate', async () => undefined);
  await assert.rejects(service.deletePayment(1), e => e.statusCode === 404);
  assert.deepEqual(queries, ['BEGIN', 'ROLLBACK']);
  assert.equal(client.release.mock.callCount(), 1);
});
