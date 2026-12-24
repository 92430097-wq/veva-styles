# Veva Styles

**Veva Styles** is a full-stack e-commerce web application for men's fashion: shirts, pants, jackets, shoes and accessories.
Customers can browse and search the catalog, manage a cart, place orders and track them. Administrators manage products, categories, orders and users from a dedicated dashboard.

> University project for **CSCI426 Advanced Web Programming, Phase 2**.

- **Live frontend:** `https://<your-username>.github.io/<repo-name>/`
- **Live API:** `https://<your-service>.onrender.com/api/health`

---

## Table of contents

1. [Features](#features)
2. [Tech stack](#tech-stack)
3. [Project structure](#project-structure)
4. [Database schema](#database-schema)
5. [API endpoints](#api-endpoints)
6. [Local setup](#local-setup)
7. [Deployment](#deployment)
8. [Default admin login](#default-admin-login)
9. [Screenshots](#screenshots)
10. [Future scope](#future-scope)

---

## Features

### Customers
- Sign up and log in (passwords hashed with **bcrypt**, sessions with **JWT**)
- Browse products with **search**, **category filter**, **sorting** (newest, price, name) and **pagination**
- Product page with image, description, price, **size selector**, quantity and live **stock status**
- **Cart** saved in `localStorage` (survives page reloads)
- **Checkout** with shipping address and phone; the order is created in a single **SQL transaction**
- **My account**: edit profile (name, email, phone, password) and view **order history** with status badges
- **Cancel pending orders** (the items go back into stock automatically)

### Administrators
- **Dashboard**: total revenue, orders, products and users, plus bar charts (orders by status, revenue for the last 6 months), low-stock alerts and recent orders
- **Products**: add / edit / delete in a modal form, with an image preview
- **Categories**: add / edit / delete
- **Orders**: filter by status, view details, change status (cancelling restores stock)
- **Users**: change role (customer / admin) and delete users. An admin cannot demote or delete themselves.

### Technical highlights
- **Role-based access control**: `authenticate` + `authorize('admin')` middleware. Customers can only access their own data.
- **Never trusts the client**: order totals are computed on the server from database prices, and product rows are locked with `SELECT ... FOR UPDATE` to prevent overselling.
- **Validation** with `express-validator` on every POST / PUT / PATCH, plus client-side validation on all forms.
- **Central error handler** with correct HTTP codes (400, 401, 403, 404, 409, 500) and friendly translation of PostgreSQL errors.
- **Security**: `helmet`, CORS whitelist, `morgan` logging, parameterized SQL only (no SQL injection), HTML-escaped e-mails.
- **Automatic database setup**: schema and seed data run when the server starts (needed on Render's free tier, which has no shell).
- **Optional notifications**: welcome / order confirmation / status update **e-mails** (nodemailer) and **SMS** (Twilio REST API). They are skipped safely when not configured.
- **Elegant responsive UI**: dark brown and beige theme, Playfair Display + Inter fonts, hover effects, loading spinners, empty states, toasts, and a styled placeholder when a product image fails to load.

---

## Tech stack

| Layer      | Technology |
|------------|------------|
| Frontend   | React 19 (Vite), React Router (HashRouter), Bootstrap 5, Bootstrap Icons |
| Backend    | Node.js, Express 5 (REST API) |
| Database   | PostgreSQL (`pg` driver, raw SQL, no ORM) |
| Auth       | bcryptjs, jsonwebtoken (JWT) |
| Validation | express-validator |
| Security   | helmet, cors, morgan |
| Extras     | nodemailer (e-mail), Twilio REST API via `fetch` (SMS) |
| Hosting    | GitHub Pages (frontend, `gh-pages`), Render (API + PostgreSQL) |

---

## Project structure

```
.
├── backend/
│   ├── scripts/smokeTest.js        # end-to-end API test (npm run test:smoke)
│   ├── src/
│   │   ├── config/env.js           # reads .env into one config object
│   │   ├── db/
│   │   │   ├── schema.sql          # CREATE TABLE IF NOT EXISTS ...
│   │   │   ├── init.js             # runs schema + seeds admin and sample data
│   │   │   ├── seedData.js         # 5 categories, 15 products
│   │   │   └── pool.js             # pg Pool + transaction helper
│   │   ├── middleware/             # auth (authenticate/authorize), validate, errorHandler
│   │   ├── validators/             # express-validator rule sets
│   │   ├── controllers/            # route logic (auth, products, categories, orders, users, admin)
│   │   ├── routes/                 # Express routers
│   │   ├── services/               # email, sms, notification services
│   │   ├── utils/ApiError.js
│   │   ├── app.js                  # Express app (middleware + routes)
│   │   └── server.js               # entry point: init DB, then listen
│   ├── .env.example
│   └── package.json
├── frontend/
│   ├── public/favicon.svg
│   ├── src/
│   │   ├── api/api.js              # the only file that calls the backend
│   │   ├── context/                # AuthContext, CartContext, ToastContext
│   │   ├── components/             # Navbar, Footer, ProductCard, ProductImage, Modal, ...
│   │   ├── pages/                  # Home, Shop, ProductDetails, Cart, Checkout, Login, Signup, Dashboard
│   │   │   └── admin/              # AdminDashboard + Overview, Products, Categories, Orders, Users
│   │   ├── styles/theme.css        # brown/beige Bootstrap theme
│   │   ├── utils/format.js
│   │   ├── App.jsx
│   │   └── main.jsx
│   ├── .env.example
│   ├── vite.config.js
│   └── package.json
├── docs/screenshots/
├── render.yaml                     # Render blueprint (API + database)
├── .gitignore
└── README.md
```

---

## Database schema

Five related tables (see [`backend/src/db/schema.sql`](backend/src/db/schema.sql)):

| Table | Main columns | Notes |
|-------|--------------|-------|
| **users** | id, name, email (UNIQUE), password_hash, phone, role, created_at | `role` CHECK IN ('customer','admin'), default 'customer' |
| **categories** | id, name (UNIQUE), description | |
| **products** | id, name, description, price, stock, image_url, sizes, category_id, created_at, updated_at | `price >= 0`, `stock >= 0`; `category_id` → categories **ON DELETE SET NULL** |
| **orders** | id, user_id, status, total, shipping_address, phone, created_at | `status` CHECK IN ('pending','processing','shipped','delivered','cancelled'); `user_id` → users **ON DELETE CASCADE** |
| **order_items** | id, order_id, product_id, product_name, quantity, unit_price, size | `quantity > 0`; `order_id` → orders **ON DELETE CASCADE**; `product_id` → products **ON DELETE SET NULL** |

`order_items.unit_price` and `order_items.product_name` are snapshots taken at purchase time, so order history stays correct even if a product's price changes or the product is deleted.

### Relationships
- A **user** has many **orders** (1 : N)
- An **order** has many **order_items** (1 : N)
- A **product** appears in many **order_items** (1 : N)
- A **category** has many **products** (1 : N)

### ER diagram

```mermaid
erDiagram
    USERS ||--o{ ORDERS : places
    ORDERS ||--|{ ORDER_ITEMS : contains
    PRODUCTS ||--o{ ORDER_ITEMS : "appears in"
    CATEGORIES ||--o{ PRODUCTS : groups

    USERS {
        int id PK
        varchar name
        varchar email UK
        varchar password_hash
        varchar phone
        varchar role "customer | admin"
        timestamptz created_at
    }
    CATEGORIES {
        int id PK
        varchar name UK
        text description
    }
    PRODUCTS {
        int id PK
        varchar name
        text description
        numeric price "CHECK >= 0"
        int stock "CHECK >= 0"
        text image_url
        text sizes
        int category_id FK
        timestamptz created_at
        timestamptz updated_at
    }
    ORDERS {
        int id PK
        int user_id FK
        varchar status
        numeric total
        text shipping_address
        varchar phone
        timestamptz created_at
    }
    ORDER_ITEMS {
        int id PK
        int order_id FK
        int product_id FK
        varchar product_name
        int quantity "CHECK > 0"
        numeric unit_price
        varchar size
    }
```

---

## API endpoints

Base URL: `http://localhost:5000/api` (local) or `https://<your-service>.onrender.com/api` (production).
Protected routes need the header `Authorization: Bearer <token>`.

| Method | Route | Access | Description |
|--------|-------|--------|-------------|
| GET | `/health` | Public | API and database health check |
| **Auth** | | | |
| POST | `/auth/signup` | Public | Create a customer account, returns `{ token, user }` |
| POST | `/auth/login` | Public | Log in, returns `{ token, user }` |
| GET | `/auth/me` | Logged in | Current user |
| **Products** | | | |
| GET | `/products?search=&category=&sort=&page=&limit=` | Public | List with search, filter, sort (`newest`, `oldest`, `price_asc`, `price_desc`, `name`) and pagination |
| GET | `/products/:id` | Public | Product details |
| POST | `/products` | Admin | Create product |
| PUT | `/products/:id` | Admin | Update product |
| DELETE | `/products/:id` | Admin | Delete product |
| **Categories** | | | |
| GET | `/categories` | Public | List categories (with product counts) |
| GET | `/categories/:id` | Public | One category |
| POST | `/categories` | Admin | Create category |
| PUT | `/categories/:id` | Admin | Update category |
| DELETE | `/categories/:id` | Admin | Delete category |
| **Orders** | | | |
| POST | `/orders` | Logged in | Create order from cart `{ items: [{product_id, quantity, size}], shipping_address, phone }` |
| GET | `/orders/my` | Logged in | My orders (with items) |
| GET | `/orders/:id` | Owner / Admin | One order |
| PATCH | `/orders/:id/cancel` | Owner | Cancel own **pending** order (restores stock) |
| GET | `/orders?status=` | Admin | All orders, optional status filter |
| PATCH | `/orders/:id/status` | Admin | Change status `{ status }` |
| **Users** | | | |
| PUT | `/users/me` | Logged in | Update own profile (`currentPassword` required to change password) |
| GET | `/users` | Admin | List users (with order counts) |
| GET | `/users/:id` | Admin | One user |
| PATCH | `/users/:id/role` | Admin | Change role `{ role }` (not on yourself) |
| DELETE | `/users/:id` | Admin | Delete user (not yourself) |
| **Admin** | | | |
| GET | `/admin/stats` | Admin | Totals, revenue, orders by status, low stock, recent orders, monthly revenue |

**Error format:** `{ "error": "Message", "details": [{ "field": "email", "message": "..." }] }`

---

## Local setup

### Prerequisites
- [Node.js](https://nodejs.org/) 18 or newer
- [PostgreSQL](https://www.postgresql.org/download/) 14 or newer
- Git

### 1. Install PostgreSQL and create the database
1. Install PostgreSQL. On Windows, use the installer from postgresql.org and remember the password you choose for the `postgres` user.
2. Open **SQL Shell (psql)** or pgAdmin and run:
   ```sql
   CREATE DATABASE veva_styles_dev;
   ```
   You do **not** need to create tables: the server does it automatically on first start.

### 2. Clone the repository
```bash
git clone https://github.com/<your-username>/<repo-name>.git
cd <repo-name>
```

### 3. Backend
```bash
cd backend
npm install
cp .env.example .env        # on Windows: copy .env.example .env
```
Edit `backend/.env`, at minimum:
```env
DATABASE_URL=postgres://postgres:<your-password>@localhost:5432/veva_styles_dev
DB_SSL=false
JWT_SECRET=<any long random string>
CLIENT_URL=http://localhost:5173
```
Start the API:
```bash
npm run dev      # with auto-reload (nodemon)
# or
npm start
```
You should see:
```
[db] Schema is up to date
[db] Default admin created: admin@vevastyles.com
[db] Seeded 5 categories and 15 products
[server] Veva Styles API running on port 5000
```
Check it at http://localhost:5000/api/health.

Optional: run the end-to-end API test (66 checks covering auth, RBAC, CRUD and orders) in a second terminal while the server runs:
```bash
npm run test:smoke
```

### 4. Frontend
```bash
cd ../frontend
npm install
cp .env.example .env        # VITE_API_URL=http://localhost:5000
npm run dev
```
Open http://localhost:5173.

---

## Deployment

### Backend + database on Render

**Option A: Blueprint (recommended).** The repository contains [`render.yaml`](render.yaml).
1. Push the repository to GitHub.
2. In the [Render dashboard](https://dashboard.render.com/) choose **New → Blueprint** and select the repository.
3. Render creates the **veva-styles-db** PostgreSQL database and the **veva-styles-api** web service. `DATABASE_URL`, `DB_SSL` and `JWT_SECRET` are set automatically.
4. When asked, fill in the remaining variables:
   - `CLIENT_URL` = `https://<your-username>.github.io` (the origin only, no path)
   - `ADMIN_EMAIL`, `ADMIN_PASSWORD`
   - SMTP / Twilio variables (optional, leave empty to disable)
5. Wait for the deploy, then open `https://<service>.onrender.com/api/health`.

**Option B: Manual.**
1. **New → PostgreSQL**, choose the free plan, and create it. Copy the **Internal Database URL**.
2. **New → Web Service**, connect the repo, then set:
   - Root directory: `backend`
   - Build command: `npm install`
   - Start command: `npm start`
3. Add the environment variables:

| Variable | Value |
|----------|-------|
| `DATABASE_URL` | Internal Database URL from step 1 |
| `DB_SSL` | `true` |
| `JWT_SECRET` | a long random string |
| `JWT_EXPIRES_IN` | `7d` |
| `CLIENT_URL` | `https://<your-username>.github.io` |
| `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` | your admin account |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | optional (e.g. Gmail app password) |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER` | optional |

> On the free plan the service sleeps after 15 minutes of inactivity. The first request can take about 30-60 seconds to wake it up.

### Frontend on GitHub Pages
1. Create `frontend/.env` with your Render URL:
   ```env
   VITE_API_URL=https://<your-service>.onrender.com
   ```
2. Build and deploy:
   ```bash
   cd frontend
   npm run deploy
   ```
   This builds the app (`vite build`) and pushes `dist/` to the `gh-pages` branch.
3. On GitHub: **Settings → Pages → Source: Deploy from a branch → `gh-pages` / root**.
4. Open `https://<your-username>.github.io/<repo-name>/`.

The app uses `HashRouter` and Vite `base: './'`, so it works in a GitHub Pages sub-folder and page refreshes never return 404.

---

## Default admin login

Created automatically on the first server start from the `ADMIN_*` environment variables:

| Email | Password |
|-------|----------|
| `admin@vevastyles.com` | `Admin@123` |

> Change `ADMIN_PASSWORD` in production. The admin is created only if no user with `ADMIN_EMAIL` exists yet.

---

## Screenshots

| Page | Screenshot |
|------|------------|
| Home | ![Home](docs/screenshots/home.png) |
| Shop | ![Shop](docs/screenshots/shop.png) |
| Product details | ![Product](docs/screenshots/product.png) |
| Cart | ![Cart](docs/screenshots/cart.png) |
| Checkout | ![Checkout](docs/screenshots/checkout.png) |
| Login | ![Login](docs/screenshots/login.png) |
| Customer dashboard | ![Dashboard](docs/screenshots/dashboard.png) |
| Admin overview | ![Admin](docs/screenshots/admin.png) |
| Admin products | ![Admin products](docs/screenshots/admin-products.png) |

---

## Future scope

- Online payments (Stripe or PayPal) instead of cash on delivery
- Image upload to cloud storage (Cloudinary / S3) instead of image URLs
- Product reviews and ratings
- Wishlist and "recently viewed" products
- Discount codes and seasonal promotions
- Product variants with stock per size
- Password reset by e-mail and e-mail verification
- Order tracking numbers and courier integration
- Arabic / French translations (i18n) and a light/dark theme toggle
- Automated unit and integration tests (Jest + Supertest) with CI on GitHub Actions
