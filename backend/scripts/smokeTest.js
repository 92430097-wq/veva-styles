/**
 * Smoke test for the main API flows.
 *
 * Do not run this file directly: use `npm test`, which creates a throwaway
 * test database, starts a server that cannot send e-mail or SMS, runs this
 * file, then deletes the test database (see scripts/runApiTests.js).
 * All test accounts use @example.com addresses, which are never e-mailed.
 */
import 'dotenv/config';
import fs from 'node:fs';

const ROOT = (process.env.SMOKE_API_URL || `http://localhost:${process.env.PORT || 5000}`).replace(/\/+$/, '');
const API = `${ROOT}/api`;
const ADMIN = {
  email: process.env.ADMIN_EMAIL || '',
  password: process.env.ADMIN_PASSWORD || '',
};

if (process.env.VEVA_TEST_RUN !== '1') {
  console.error('Run the tests with "npm test" (throwaway database, no e-mails sent).');
  process.exit(1);
}
if (!['localhost', '127.0.0.1'].includes(new URL(ROOT).hostname)) {
  console.error(`Refusing to run: ${ROOT} is not on this computer (the test creates fake orders).`);
  process.exit(1);
}
if (!ADMIN.email || !ADMIN.password) {
  console.error('Set ADMIN_EMAIL and ADMIN_PASSWORD (the admin of the test database).');
  process.exit(1);
}

let passed = 0;
let failed = 0;

/** Small fetch helper that returns { status, body }. */
const call = async (method, path, { token, body, ip } = {}) => {
  const res = await fetch(API + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      // Pretend to be another client (rate-limit tests). Only works without a
      // proxy in front, i.e. on this computer; on Render the real IP is used.
      ...(ip ? { 'X-Forwarded-For': ip } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, body: data };
};

/** Assert that a response has the expected status code. */
const expect = (label, res, status) => {
  if (res.status === status) {
    passed += 1;
    console.log(`  PASS  ${label} (${res.status})`);
  } else {
    failed += 1;
    console.log(`  FAIL  ${label}: expected ${status}, got ${res.status}`, JSON.stringify(res.body));
  }
  return res.body;
};

const check = (label, condition, extra = '') => {
  if (condition) {
    passed += 1;
    console.log(`  PASS  ${label}`);
  } else {
    failed += 1;
    console.log(`  FAIL  ${label} ${extra}`);
  }
};

const run = async () => {
  console.log(`Testing ${API}\n`);
  const unique = Date.now();

  console.log('Health');
  const rootHealth = await fetch(`${ROOT}/health`);
  check('GET /health (no database) -> 200', rootHealth.status === 200, `got ${rootHealth.status}`);
  expect('GET /api/health', await call('GET', '/health'), 200);

  console.log('\nAuth');
  const customerEmail = `customer${unique}@example.com`;
  const signup = expect('Signup customer', await call('POST', '/auth/signup', {
    body: { name: 'Test Customer', email: customerEmail, password: 'secret123', phone: '+96170000000' },
  }), 201);
  const customerToken = signup.token;
  check('New user has role customer', signup.user?.role === 'customer');
  check('Password hash is never returned', signup.user && !('password_hash' in signup.user));

  expect('Duplicate email -> 409', await call('POST', '/auth/signup', {
    body: { name: 'Again', email: customerEmail, password: 'secret123' },
  }), 409);
  expect('Invalid email -> 400', await call('POST', '/auth/signup', {
    body: { name: 'Bad', email: 'not-an-email', password: 'secret123' },
  }), 400);
  expect('Short password -> 400', await call('POST', '/auth/signup', {
    body: { name: 'Bad', email: `short${unique}@example.com`, password: '123' },
  }), 400);
  expect('Wrong password -> 401', await call('POST', '/auth/login', {
    body: { email: customerEmail, password: 'wrong-password' },
  }), 401);
  expect('Login customer', await call('POST', '/auth/login', {
    body: { email: customerEmail, password: 'secret123' },
  }), 200);

  const adminLogin = expect('Login admin', await call('POST', '/auth/login', { body: ADMIN }), 200);
  const adminToken = adminLogin.token;
  expect('GET /auth/me with token', await call('GET', '/auth/me', { token: customerToken }), 200);
  expect('GET /auth/me without token -> 401', await call('GET', '/auth/me'), 401);
  expect('GET /auth/me with bad token -> 401', await call('GET', '/auth/me', { token: 'abc.def.ghi' }), 401);

  console.log('\nRBAC (customer must be blocked from admin routes)');
  expect('Customer GET /admin/stats -> 403', await call('GET', '/admin/stats', { token: customerToken }), 403);
  expect('Customer GET /users -> 403', await call('GET', '/users', { token: customerToken }), 403);
  expect('Customer GET /orders (all) -> 403', await call('GET', '/orders', { token: customerToken }), 403);
  expect('Customer POST /products -> 403', await call('POST', '/products', {
    token: customerToken, body: { name: 'Hack', price: 1, stock: 1 },
  }), 403);
  expect('Guest POST /products -> 401', await call('POST', '/products', {
    body: { name: 'Hack', price: 1, stock: 1 },
  }), 401);

  console.log('\nCategories CRUD (admin)');
  const cat = expect('Create category', await call('POST', '/categories', {
    token: adminToken, body: { name: `Test Cat ${unique}`, description: 'Temporary' },
  }), 201).category;
  expect('Duplicate category -> 409', await call('POST', '/categories', {
    token: adminToken, body: { name: `Test Cat ${unique}` },
  }), 409);
  expect('Update category', await call('PUT', `/categories/${cat.id}`, {
    token: adminToken, body: { name: `Test Cat ${unique} v2`, description: 'Updated' },
  }), 200);
  expect('List categories (public)', await call('GET', '/categories'), 200);

  console.log('\nProducts CRUD (admin)');
  const list = expect('List products (public)', await call('GET', '/products?limit=5&sort=price_asc'), 200);
  check('Pagination info returned', list.pagination?.limit === 5 && list.products.length <= 5);
  expect('Search products', await call('GET', '/products?search=shirt'), 200);
  expect('Invalid sort -> 400', await call('GET', '/products?sort=DROP'), 400);
  expect('Negative price -> 400', await call('POST', '/products', {
    token: adminToken, body: { name: 'Bad', price: -5, stock: 1 },
  }), 400);
  expect('Non-integer stock -> 400', await call('POST', '/products', {
    token: adminToken, body: { name: 'Bad', price: 5, stock: 1.5 },
  }), 400);
  const product = expect('Create product', await call('POST', '/products', {
    token: adminToken,
    body: { name: `Test Shirt ${unique}`, description: 'Test', price: 25.5, stock: 5, sizes: 'S, M ,L', category_id: cat.id },
  }), 201).product;
  check('Sizes are cleaned', product?.sizes === 'S,M,L', product?.sizes);
  expect('Get product by id', await call('GET', `/products/${product.id}`), 200);
  expect('Update product', await call('PUT', `/products/${product.id}`, {
    token: adminToken,
    body: { name: `Test Shirt ${unique}`, description: 'Updated', price: 30, stock: 5, sizes: 'S,M,L', category_id: cat.id },
  }), 200);
  expect('Unknown product -> 404', await call('GET', '/products/999999'), 404);
  expect('Invalid id -> 400', await call('GET', '/products/abc'), 400);

  console.log('\nOrders (customer)');
  expect('Order with no size -> 400', await call('POST', '/orders', {
    token: customerToken,
    body: { items: [{ product_id: product.id, quantity: 1 }], shipping_address: '123 Main Road, Halba, Akkar', phone: '+96170000000' },
  }), 400);
  expect('Order more than stock -> 400', await call('POST', '/orders', {
    token: customerToken,
    body: { items: [{ product_id: product.id, quantity: 6, size: 'M' }], shipping_address: '123 Main Road, Halba, Akkar', phone: '+96170000000' },
  }), 400);
  expect('Quantity 0 -> 400', await call('POST', '/orders', {
    token: customerToken,
    body: { items: [{ product_id: product.id, quantity: 0, size: 'M' }], shipping_address: '123 Main Road, Halba, Akkar', phone: '+96170000000' },
  }), 400);
  const order = expect('Create order', await call('POST', '/orders', {
    token: customerToken,
    body: {
      // unit_price is ignored by the server; it uses the database price (30)
      items: [{ product_id: product.id, quantity: 2, size: 'M', unit_price: 0.01 }],
      shipping_address: '123 Main Road, Halba, Akkar',
      phone: '+96170000000',
    },
  }), 201).order;
  check('Total computed on server (2 x 30 = 60)', order?.total === 60, `got ${order?.total}`);
  const afterOrder = (await call('GET', `/products/${product.id}`)).body.product;
  check('Stock decreased 5 -> 3', afterOrder.stock === 3, `got ${afterOrder.stock}`);

  const myOrders = expect('List my orders', await call('GET', '/orders/my', { token: customerToken }), 200);
  check('My orders include items', myOrders.orders?.[0]?.items?.length === 1);

  // A second customer must not see the first customer's order
  const other = (await call('POST', '/auth/signup', {
    body: { name: 'Other Customer', email: `other${unique}@example.com`, password: 'secret123' },
  })).body;
  expect("Other customer cannot view someone else's order -> 404", await call('GET', `/orders/${order.id}`, { token: other.token }), 404);
  expect("Other customer cannot cancel someone else's order -> 404", await call('PATCH', `/orders/${order.id}/cancel`, { token: other.token }), 404);

  expect('Cancel own pending order', await call('PATCH', `/orders/${order.id}/cancel`, { token: customerToken }), 200);
  const afterCancel = (await call('GET', `/products/${product.id}`)).body.product;
  check('Stock restored 3 -> 5', afterCancel.stock === 5, `got ${afterCancel.stock}`);
  expect('Cancel again -> 400', await call('PATCH', `/orders/${order.id}/cancel`, { token: customerToken }), 400);

  console.log('\nNo duplicate orders (same checkout id)');
  const requestId = crypto.randomUUID();
  const orderBody = {
    items: [{ product_id: product.id, quantity: 1, size: 'S' }],
    shipping_address: '123 Main Road, Halba, Akkar',
    phone: '+96170000000',
    client_request_id: requestId,
  };
  const first = expect('First submit creates the order', await call('POST', '/orders', { token: customerToken, body: orderBody }), 201).order;
  const again = expect('Same checkout id again -> 200, no new order', await call('POST', '/orders', { token: customerToken, body: orderBody }), 200).order;
  check('Both answers are the same order', first?.id === again?.id, `${first?.id} vs ${again?.id}`);
  // Double click: two identical requests at the same moment
  const doubleId = crypto.randomUUID();
  const [r1, r2] = await Promise.all([
    call('POST', '/orders', { token: customerToken, body: { ...orderBody, client_request_id: doubleId } }),
    call('POST', '/orders', { token: customerToken, body: { ...orderBody, client_request_id: doubleId } }),
  ]);
  check('Simultaneous double click -> one order', r1.body.order?.id === r2.body.order?.id && [r1.status, r2.status].sort().join() === '200,201', `${r1.status}/${r2.status} ids ${r1.body.order?.id}/${r2.body.order?.id}`);
  const afterDup = (await call('GET', `/products/${product.id}`)).body.product;
  check('Stock decreased only twice (5 -> 3)', afterDup.stock === 3, `got ${afterDup.stock}`);
  for (const o of [first, r1.body.order]) {
    await call('PATCH', `/orders/${o.id}/cancel`, { token: customerToken });
  }
  expect('Invalid checkout id -> 400', await call('POST', '/orders', { token: customerToken, body: { ...orderBody, client_request_id: 'abc' } }), 400);

  console.log('\nOrders (admin)');
  const order2 = (await call('POST', '/orders', {
    token: customerToken,
    body: { items: [{ product_id: product.id, quantity: 1, size: 'L' }], shipping_address: '123 Main Road, Halba, Akkar', phone: '+96170000000' },
  })).body.order;
  expect('Admin lists all orders', await call('GET', '/orders', { token: adminToken }), 200);
  expect('Admin filters orders by status', await call('GET', '/orders?status=pending', { token: adminToken }), 200);
  expect('Admin sets status shipped', await call('PATCH', `/orders/${order2.id}/status`, {
    token: adminToken, body: { status: 'shipped' },
  }), 200);
  expect('Invalid status -> 400', await call('PATCH', `/orders/${order2.id}/status`, {
    token: adminToken, body: { status: 'lost' },
  }), 400);
  expect('Customer cannot cancel shipped order -> 400', await call('PATCH', `/orders/${order2.id}/cancel`, { token: customerToken }), 400);
  expect('Admin archives an order', await call('PATCH', `/orders/${order2.id}/archive`, { token: adminToken }), 200);
  const activeOrders = (await call('GET', '/orders', { token: adminToken })).body.orders;
  const archivedOrders = (await call('GET', '/orders?archived=archived', { token: adminToken })).body.orders;
  check('Archived order hidden from the normal list', !activeOrders.some((o) => o.id === order2.id));
  check('Archived order shown in the Archived list', archivedOrders.some((o) => o.id === order2.id));
  expect('Admin restores the order', await call('PATCH', `/orders/${order2.id}/restore`, { token: adminToken }), 200);
  expect('Customer cannot archive orders -> 403', await call('PATCH', `/orders/${order2.id}/archive`, { token: customerToken }), 403);

  console.log('\nUsers');
  expect('Customer updates own profile', await call('PUT', '/users/me', {
    token: customerToken, body: { name: 'Renamed Customer', phone: '+96171111111' },
  }), 200);
  expect('Password change needs current password -> 400', await call('PUT', '/users/me', {
    token: customerToken, body: { password: 'newpass123' },
  }), 400);
  const users = expect('Admin lists users', await call('GET', '/users', { token: adminToken }), 200).users;
  const adminId = users.find((u) => u.email === ADMIN.email.toLowerCase())?.id;
  expect('Admin cannot demote self -> 400', await call('PATCH', `/users/${adminId}/role`, {
    token: adminToken, body: { role: 'customer' },
  }), 400);
  expect('Admin cannot archive self -> 400', await call('PATCH', `/users/${adminId}/archive`, { token: adminToken }), 400);
  expect('Admin promotes other user', await call('PATCH', `/users/${other.user.id}/role`, {
    token: adminToken, body: { role: 'admin' },
  }), 200);
  expect('Admin archives other user', await call('PATCH', `/users/${other.user.id}/archive`, { token: adminToken }), 200);
  expect('Archived user token -> 401', await call('GET', '/auth/me', { token: other.token }), 401);
  expect('Archived user cannot log in -> 403', await call('POST', '/auth/login', {
    body: { email: `other${unique}@example.com`, password: 'secret123' },
  }), 403);
  const archivedUsers = (await call('GET', '/users?archived=archived', { token: adminToken })).body.users;
  check('Archived user listed under Archived', archivedUsers.some((u) => u.id === other.user.id));
  expect('Admin restores the user', await call('PATCH', `/users/${other.user.id}/restore`, { token: adminToken }), 200);
  expect('Restored user can log in', await call('POST', '/auth/login', {
    body: { email: `other${unique}@example.com`, password: 'secret123' },
  }), 200);
  expect('DELETE /users/:id archives (customer with orders)', await call('DELETE', `/users/${signup.user.id}`, { token: adminToken }), 200);
  const keptOrders = (await call('GET', '/orders?archived=all', { token: adminToken })).body.orders;
  check("Archived customer's orders are kept", keptOrders.some((o) => o.user_id === signup.user.id));
  await call('PATCH', `/users/${signup.user.id}/restore`, { token: adminToken });

  console.log('\nAdmin stats');
  const stats = expect('GET /admin/stats', await call('GET', '/admin/stats', { token: adminToken }), 200);
  check('Stats contain totals', typeof stats.totalUsers === 'number' && typeof stats.revenue === 'number');

  console.log('\nArchive and restore (products, categories)');
  expect('Archive category with products -> 409', await call('PATCH', `/categories/${cat.id}/archive`, { token: adminToken }), 409);
  expect('Archive product', await call('PATCH', `/products/${product.id}/archive`, { token: adminToken }), 200);
  const publicList = (await call('GET', `/products?search=${encodeURIComponent(`Test Shirt ${unique}`)}`)).body.products;
  check('Archived product hidden from the store', publicList.length === 0);
  const guestArchived = (await call('GET', '/products?archived=archived')).body.products;
  check('Guests cannot list archived products', guestArchived.every((p) => !p.archived_at));
  const adminArchived = (await call('GET', '/products?archived=archived', { token: adminToken })).body.products;
  check('Admin sees it in the Archived list', adminArchived.some((p) => p.id === product.id));
  const archivedProduct = (await call('GET', `/products/${product.id}`)).body.product;
  check('Old product link still works and says archived', Boolean(archivedProduct?.archived_at));
  expect('Ordering an archived product -> 400', await call('POST', '/orders', {
    token: customerToken,
    body: { items: [{ product_id: product.id, quantity: 1, size: 'M' }], shipping_address: '123 Main Road, Halba, Akkar', phone: '+96170000000' },
  }), 400);
  expect('Restore product', await call('PATCH', `/products/${product.id}/restore`, { token: adminToken }), 200);
  const restoredList = (await call('GET', `/products?search=${encodeURIComponent(`Test Shirt ${unique}`)}`)).body.products;
  check('Restored product is back in the store', restoredList.length === 1);
  expect('DELETE /products/:id archives', await call('DELETE', `/products/${product.id}`, { token: adminToken }), 200);
  expect('Archive the now-empty category', await call('DELETE', `/categories/${cat.id}`, { token: adminToken }), 200);
  const publicCats = (await call('GET', '/categories')).body.categories;
  check('Archived category hidden from the store', !publicCats.some((c) => c.id === cat.id));
  expect('Product cannot move into an archived category -> 400', await call('PUT', `/products/${product.id}`, {
    token: adminToken,
    body: { name: `Test Shirt ${unique}`, price: 30, stock: 5, sizes: 'S,M,L', category_id: cat.id },
  }), 400);
  expect('Restore category', await call('PATCH', `/categories/${cat.id}/restore`, { token: adminToken }), 200);
  const historyAfterArchive = (await call('GET', '/orders/my', { token: customerToken })).body.orders;
  check('Order history keeps product name after archiving', historyAfterArchive?.[0]?.items?.[0]?.name?.startsWith('Test Shirt'));

  console.log('\nStore details');
  const storeInfo = expect('GET /api/store', await call('GET', '/store'), 200).store;
  check('Store e-mail comes from STORE_EMAIL', storeInfo?.email === 'store-test@example.com', JSON.stringify(storeInfo));
  check('No made-up phone number', storeInfo?.phone === '');
  check('Store address comes from STORE_ADDRESS', storeInfo?.address === 'Andaket, Akkar, Lebanon');

  console.log('\nE-mail log (nothing is really sent in tests)');
  // E-mails are written in the background: give them a moment.
  await new Promise((r) => setTimeout(r, 800));
  expect('Customer GET /admin/emails -> 403', await call('GET', '/admin/emails', { token: customerToken }), 403);
  const emailList = expect('Admin GET /admin/emails', await call('GET', '/admin/emails?page=1', { token: adminToken }), 200);
  const allEmails = [];
  for (let pageNo = 1; pageNo <= emailList.pagination.totalPages; pageNo += 1) {
    allEmails.push(...(await call('GET', `/admin/emails?page=${pageNo}`, { token: adminToken })).body.emails);
  }
  const mine = (kind, orderId) =>
    allEmails.filter((e) => e.kind === kind && (orderId ? e.order_id === orderId : e.to_email === customerEmail));
  check('Welcome e-mail logged for the new customer', mine('welcome').length === 1);
  check('"Order received" logged for the order', mine('order_received', order.id).length === 1);
  check('"New order" e-mail to STORE_EMAIL logged', allEmails.some((e) => e.kind === 'admin_new_order' && e.order_id === order.id && e.to_email === 'store-test@example.com'));
  check('"Order cancelled" logged when the customer cancelled', mine('order_cancelled', order.id).length === 1);
  check('"Status changed" logged when admin set shipped', mine('order_status', order2.id).length >= 1);
  check('Every test e-mail is "skipped", none "sent"', allEmails.length > 0 && allEmails.every((e) => e.status === 'skipped'), JSON.stringify(allEmails.map((e) => e.status)));
  check('Log rows do not expose saved content', allEmails.every((e) => !('data' in e)));
  const problems = (await call('GET', '/admin/emails?status=problems', { token: adminToken })).body.emails;
  check('Filter "problems" lists skipped/failed only', problems.every((e) => ['failed', 'skipped'].includes(e.status)));
  const welcomeRow = mine('welcome')[0];
  const resent = expect('Admin resends an e-mail', await call('POST', `/admin/emails/${welcomeRow.id}/resend`, { token: adminToken }), 200).email;
  check('Resend counted and still not sent to a test address', resent?.id === welcomeRow.id && resent?.status === 'skipped' && resent?.error?.includes('test address'));
  expect('Resend unknown e-mail -> 404', await call('POST', '/admin/emails/999999/resend', { token: adminToken }), 404);

  console.log('\nPassword reset');
  const serverLogText = () => (process.env.VEVA_TEST_SERVER_LOG && fs.existsSync(process.env.VEVA_TEST_SERVER_LOG) ? fs.readFileSync(process.env.VEVA_TEST_SERVER_LOG, 'utf8') : '');
  const resetLinkFor = async (email) => {
    for (let i = 0; i < 20; i += 1) {
      const links = [...serverLogText().matchAll(/reset link for (\S+): \S+#token=([A-Za-z0-9_-]+)/g)].filter((m) => m[1] === email);
      if (links.length) return links[links.length - 1][2];
      await new Promise((r) => setTimeout(r, 200));
    }
    return '';
  };
  const unknown = expect('Forgot password, unknown e-mail -> 200', await call('POST', '/auth/forgot-password', { body: { email: `nobody${unique}@example.com` } }), 200);
  const known = expect('Forgot password, known e-mail -> 200', await call('POST', '/auth/forgot-password', { body: { email: customerEmail } }), 200);
  check('Same answer for known and unknown e-mails', unknown.message === known.message);
  expect('Forgot password, invalid e-mail -> 400', await call('POST', '/auth/forgot-password', { body: { email: 'nope' } }), 400);
  const token1 = await resetLinkFor(customerEmail);
  check('Reset link created (development log)', token1.length === 43);
  await new Promise((r) => setTimeout(r, 300));
  const resetLogged = (await call('GET', '/admin/emails', { token: adminToken })).body.emails.find((e) => e.kind === 'password_reset' && e.to_email === customerEmail);
  check('Password-reset e-mail logged', Boolean(resetLogged));
  expect('Password-reset e-mail cannot be resent -> 400', await call('POST', `/admin/emails/${resetLogged?.id}/resend`, { token: adminToken }), 400);
  expect('Reset with a wrong token -> 400', await call('POST', '/auth/reset-password', { body: { token: 'A'.repeat(43), password: 'brand-new-pass' } }), 400);
  expect('Reset with a malformed token -> 400', await call('POST', '/auth/reset-password', { body: { token: 'short', password: 'brand-new-pass' } }), 400);
  expect('Reset with a too short password -> 400', await call('POST', '/auth/reset-password', { body: { token: token1, password: '123' } }), 400);
  // A second request makes the first link stop working.
  await call('POST', '/auth/forgot-password', { body: { email: customerEmail } });
  let token2 = '';
  for (let i = 0; i < 20 && (!token2 || token2 === token1); i += 1) {
    token2 = await resetLinkFor(customerEmail);
    if (token2 === token1) await new Promise((r) => setTimeout(r, 200));
  }
  check('A new request gives a new link', token2 && token2 !== token1);
  expect('The older link no longer works -> 400', await call('POST', '/auth/reset-password', { body: { token: token1, password: 'brand-new-pass' } }), 400);
  // Make sure the session we have is older (in whole seconds) than the reset.
  await new Promise((r) => setTimeout(r, 1100));
  expect('Reset with the newest link -> 200', await call('POST', '/auth/reset-password', { body: { token: token2, password: 'brand-new-pass' } }), 200);
  expect('The same link cannot be used twice -> 400', await call('POST', '/auth/reset-password', { body: { token: token2, password: 'another-pass' } }), 400);
  expect('Session from before the reset -> 401', await call('GET', '/auth/me', { token: customerToken }), 401);
  expect('Old password no longer works -> 401', await call('POST', '/auth/login', { body: { email: customerEmail, password: 'secret123' } }), 401);
  const relogin = expect('New password works', await call('POST', '/auth/login', { body: { email: customerEmail, password: 'brand-new-pass' } }), 200);
  expect('New session works', await call('GET', '/auth/me', { token: relogin.token }), 200);
  // Per account: at most 3 links per hour (2 used above), from another client IP.
  await call('POST', '/auth/forgot-password', { body: { email: customerEmail }, ip: '203.0.113.20' });
  await call('POST', '/auth/forgot-password', { body: { email: customerEmail }, ip: '203.0.113.20' });
  await new Promise((r) => setTimeout(r, 800));
  const resetCount = [...serverLogText().matchAll(/reset link for (\S+):/g)].filter((m) => m[1] === customerEmail).length;
  check('At most 3 reset links per account per hour', resetCount === 3, `got ${resetCount}`);
  check('The reset link is never in email_log', !JSON.stringify((await call('GET', '/admin/emails', { token: adminToken })).body).includes('#token='));
  // Per IP: 5 forgot-password requests per 15 minutes.
  const fromOneIp = [];
  for (let i = 0; i < 6; i += 1) {
    fromOneIp.push((await call('POST', '/auth/forgot-password', { body: { email: `nobody${unique}@example.com` }, ip: '203.0.113.30' })).status);
  }
  check('Per IP: 5 requests allowed, the 6th -> 429', fromOneIp.join(',') === '200,200,200,200,200,429', fromOneIp.join(','));

  expect('Unknown route -> 404', await call('GET', '/nope'), 404);

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed === 0 ? 0 : 1);
};

run().catch((err) => {
  console.error('Smoke test crashed:', err.message);
  process.exit(1);
});
