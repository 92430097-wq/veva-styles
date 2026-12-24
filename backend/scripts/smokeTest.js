/**
 * Smoke test for the main API flows. Run it against a running server:
 *   npm run test:smoke                     (defaults to http://localhost:5000)
 *   API_URL=https://my-api.onrender.com npm run test:smoke
 *
 * It creates a test customer, products, categories and orders, so run it
 * against a local/development database, not your real store.
 */
import 'dotenv/config';

const API = (process.env.API_URL || `http://localhost:${process.env.PORT || 5000}`) + '/api';
const ADMIN = {
  email: process.env.ADMIN_EMAIL || 'admin@vevastyles.com',
  password: process.env.ADMIN_PASSWORD || 'Admin@123',
};

let passed = 0;
let failed = 0;

/** Small fetch helper that returns { status, body }. */
const call = async (method, path, { token, body } = {}) => {
  const res = await fetch(API + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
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
  expect('GET /health', await call('GET', '/health'), 200);

  console.log('\nAuth');
  const customerEmail = `customer${unique}@test.com`;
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
    body: { name: 'Bad', email: `short${unique}@test.com`, password: '123' },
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
    body: { items: [{ product_id: product.id, quantity: 1 }], shipping_address: '123 Main St, Beirut', phone: '+96170000000' },
  }), 400);
  expect('Order more than stock -> 400', await call('POST', '/orders', {
    token: customerToken,
    body: { items: [{ product_id: product.id, quantity: 6, size: 'M' }], shipping_address: '123 Main St, Beirut', phone: '+96170000000' },
  }), 400);
  expect('Quantity 0 -> 400', await call('POST', '/orders', {
    token: customerToken,
    body: { items: [{ product_id: product.id, quantity: 0, size: 'M' }], shipping_address: '123 Main St, Beirut', phone: '+96170000000' },
  }), 400);
  const order = expect('Create order', await call('POST', '/orders', {
    token: customerToken,
    body: {
      // unit_price is ignored by the server; it uses the database price (30)
      items: [{ product_id: product.id, quantity: 2, size: 'M', unit_price: 0.01 }],
      shipping_address: '123 Main St, Beirut',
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
    body: { name: 'Other Customer', email: `other${unique}@test.com`, password: 'secret123' },
  })).body;
  expect("Other customer cannot view someone else's order -> 404", await call('GET', `/orders/${order.id}`, { token: other.token }), 404);
  expect("Other customer cannot cancel someone else's order -> 404", await call('PATCH', `/orders/${order.id}/cancel`, { token: other.token }), 404);

  expect('Cancel own pending order', await call('PATCH', `/orders/${order.id}/cancel`, { token: customerToken }), 200);
  const afterCancel = (await call('GET', `/products/${product.id}`)).body.product;
  check('Stock restored 3 -> 5', afterCancel.stock === 5, `got ${afterCancel.stock}`);
  expect('Cancel again -> 400', await call('PATCH', `/orders/${order.id}/cancel`, { token: customerToken }), 400);

  console.log('\nOrders (admin)');
  const order2 = (await call('POST', '/orders', {
    token: customerToken,
    body: { items: [{ product_id: product.id, quantity: 1, size: 'L' }], shipping_address: '123 Main St, Beirut', phone: '+96170000000' },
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
  expect('Admin cannot delete self -> 400', await call('DELETE', `/users/${adminId}`, { token: adminToken }), 400);
  expect('Admin promotes other user', await call('PATCH', `/users/${other.user.id}/role`, {
    token: adminToken, body: { role: 'admin' },
  }), 200);
  expect('Admin deletes other user', await call('DELETE', `/users/${other.user.id}`, { token: adminToken }), 200);
  expect('Deleted user token -> 401', await call('GET', '/auth/me', { token: other.token }), 401);

  console.log('\nAdmin stats');
  const stats = expect('GET /admin/stats', await call('GET', '/admin/stats', { token: adminToken }), 200);
  check('Stats contain totals', typeof stats.totalUsers === 'number' && typeof stats.revenue === 'number');

  console.log('\nCleanup');
  expect('Delete product (admin)', await call('DELETE', `/products/${product.id}`, { token: adminToken }), 200);
  expect('Delete category (admin)', await call('DELETE', `/categories/${cat.id}`, { token: adminToken }), 200);
  const historyAfterDelete = (await call('GET', '/orders/my', { token: customerToken })).body.orders;
  check('Order history keeps product name after deletion', historyAfterDelete?.[0]?.items?.[0]?.name?.startsWith('Test Shirt'));
  expect('Unknown route -> 404', await call('GET', '/nope'), 404);

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed === 0 ? 0 : 1);
};

run().catch((err) => {
  console.error('Smoke test crashed:', err.message);
  process.exit(1);
});
