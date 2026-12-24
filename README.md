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
| Frontend   | React 19 (Vite), React Router (BrowserRouter, clean URLs), Bootstrap 5, Bootstrap Icons |
| Backend    | Node.js, Express 5 (REST API) |
| Database   | PostgreSQL (`pg` driver, raw SQL, no ORM) |
| Auth       | bcryptjs, jsonwebtoken (JWT) |
| Validation | express-validator |
| Security   | helmet, cors, morgan |
| Extras     | nodemailer (e-mail), Twilio REST API via `fetch` (SMS) |
| Hosting    | Render Static Site (frontend), Render web service (API), Neon PostgreSQL; all in Frankfurt |

---

## Project structure

```
.
├── backend/
│   ├── scripts/smokeTest.js        # end-to-end API test (run with: npm test)
│   ├── src/
│   │   ├── config/env.js           # reads .env into one config object
│   │   ├── db/
│   │   │   ├── migrations/         # numbered SQL migrations (never edited once applied)
│   │   │   ├── init.js             # startup check: migrations applied, admin exists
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
| POST | `/auth/forgot-password` | Public | `{ email }`: emails a single-use reset link (60 min). Same answer for every address; max 3 links per account per hour, 5 requests per IP per 15 min |
| POST | `/auth/reset-password` | Public | `{ token, password }`: sets the new password; sessions from before stop working |
| GET | `/store` | Public | Store contact details for the footer (from `STORE_*` env variables) |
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
| GET | `/admin/emails?status=&kind=&page=` | Admin | Every email the store tried to send (sent / failed / not sent) |
| POST | `/admin/emails/:id/resend` | Admin | Send a logged email again (not password-reset emails) |

**Error format:** `{ "error": "Message", "details": [{ "field": "email", "message": "..." }] }`

---

## Local setup

### Prerequisites
- [Node.js](https://nodejs.org/) 20 or newer
- [PostgreSQL](https://www.postgresql.org/download/) 16 or newer (18 recommended; includes `pg_dump` / `pg_restore`)
- Git

### 1. Create a local database
Your laptop always uses a database **on this computer**. The server refuses to start in development if `DATABASE_URL` points anywhere else, so the real store data can never be touched by accident.

Open **SQL Shell (psql)** or pgAdmin and run:
```sql
CREATE DATABASE veva_styles_dev;
```

### 2. Backend
```bash
cd backend
npm install
cp .env.example .env        # on Windows: copy .env.example .env
```
Edit `backend/.env`: set `DATABASE_URL`, `ADMIN_EMAIL` and `ADMIN_PASSWORD` (see the comments in [.env.example](backend/.env.example)). Then:
```bash
npm run db:migrate   # creates the tables (takes a backup first if the database has data)
npm run db:seed      # optional: 15 sample products, local databases only
npm run dev          # start the API with auto-reload
```
Check it at http://localhost:5000/health.

On your laptop, e-mails and SMS are **written to the log, never sent** (`NOTIFY_MODE=log`). To test real e-mail, run `npm run test:email -- --send`, which sends one message to `elyasemaan285@gmail.com` only.

### 3. Frontend
```bash
cd ../frontend
npm install
cp .env.example .env        # VITE_API_URL=http://localhost:5000
npm run dev
```
Open http://localhost:5173.

### Tests
```bash
cd backend
npm test
```
Creates a throwaway database `veva_test_<time>`, starts the API with email and SMS disabled, runs about 130 API checks (auth, password reset, permissions, orders, stock, duplicate orders, archiving, email log), then tests the Gmail and Brevo code against **fake Google and Brevo servers on this computer**, and deletes the test database. Test accounts use `@example.com` addresses, which are never emailed.

---

## Store email (Gmail API)

Production sends email through the **Gmail API over HTTPS** with OAuth2 and only the `gmail.send` permission (Render's free plan blocks SMTP). `EMAIL_PROVIDER=gmail` or `brevo` chooses the provider; Brevo stays available for when the store has its own domain.

| Email | When | To |
|---|---|---|
| Welcome | signup | customer |
| Order received | order placed | customer |
| New order | order placed | `STORE_EMAIL` (admin) |
| Order status changed | admin sets processing / shipped / delivered | customer |
| Order cancelled | customer or admin cancels | customer |
| Password reset | "Forgot your password?" | customer |

- Every email has an HTML and a plain text version. Preview all of them without sending: `npm run email:preview` (opens nothing, writes `backend/email-previews/index.html`).
- Emails are sent in the background: a failed email **never** blocks a signup or an order. Each attempt is logged in the `email_log` table; **Admin → Emails** shows sent / failed / not sent and has a **Resend** button. Password-reset links are single-use and are never stored, so they cannot be resent.
- Settings (Render → veva-styles-api → Environment): `EMAIL_PROVIDER=gmail`, `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, `GMAIL_REFRESH_TOKEN`, `EMAIL_FROM`, `EMAIL_FROM_NAME`, `EMAIL_REPLY_TO`, `STORE_EMAIL`, `STORE_ADDRESS`. The three `GMAIL_*` values are secrets: only in Render, never in git or on the laptop.
- The Google Cloud app must be **published (In production)**; in "Testing" Google expires the refresh token after 7 days.
- Daily limit: a personal Gmail account can send about 500 emails a day. The store stops at `GMAIL_DAILY_LIMIT` (default 400) per 24 hours; emails over the limit are marked failed and can be resent later. Admin → Emails shows the count and a red warning if the limit is reached, if Google access was revoked, or if the Google settings are wrong.
- Moving to your own domain later (e.g. `orders@yourdomain.com`): verify the domain in Brevo, then set `EMAIL_PROVIDER=brevo`, `BREVO_API_KEY` and `EMAIL_FROM` / `EMAIL_REPLY_TO`. No code change.
- On the laptop and in tests nothing is sent (`NOTIFY_MODE=log`): emails are only logged. `npm run test:email` checks the provider without sending; `npm run test:email -- --send` sends one test email to `DEV_EMAIL_ALLOWLIST` only.

---

## Database: migrations, backups and safety

| Command (in `backend/`) | What it does |
|---|---|
| `npm run db:status` | Lists applied and pending migrations |
| `npm run db:migrate` | Backup, restore check of that backup, then applies pending migrations (each in a transaction) |
| `npm run db:backup` | Full backup into `backend/backups/` (git-ignored); encrypted when `BACKUP_PASSPHRASE` is set |
| `npm run db:verify-backup` | Restores the newest backup into a temporary database and proves it is identical |
| `npm run db:seed` | Sample products; refuses production and remote databases |
| `npm run db:copy-to-new` | One-time copy of the local database into an empty `NEW_DATABASE_URL` (Neon), with a full comparison |

Rules built into the code:
- The server **never** creates, drops, resets or seeds tables on start or redeploy. It only checks that all migrations are applied, and refuses to start if not.
- Migrations are numbered files in [backend/src/db/migrations](backend/src/db/migrations). Never edit an applied one; add a new file.
- Products, categories, customers and orders are **archived, never deleted** (admin → Archived → Restore). The database itself refuses `DELETE` and `TRUNCATE` on these tables.
- Placing an order carries a checkout id, so a double click or a retry while the server wakes up can never create two orders.

### Production backups (GitHub Actions → Backblaze B2)
[.github/workflows/backup.yml](.github/workflows/backup.yml) runs every night. It dumps the Neon database, encrypts the dump (AES-256), restores it into a temporary PostgreSQL to prove it is complete, and uploads it to a private B2 bucket. The bucket is set to "Keep all versions", so backups are never deleted automatically (each one is small; B2 bills only above 10 GB). If a run fails, GitHub emails you.

Production migrations run only by hand: **Actions → Migrate production database → Run workflow → type `MIGRATE`**. That workflow backs up, checks the backup, uploads it, then migrates.

GitHub secrets needed (Settings → Secrets and variables → Actions): `PROD_DATABASE_URL`, `BACKUP_PASSPHRASE`, `B2_BUCKET`, `B2_ENDPOINT`, `B2_KEY_ID`, `B2_APPLICATION_KEY`.

### Restoring a backup
1. Download the `.dump.gpg` file from the B2 bucket.
2. Decrypt it (Git Bash on Windows includes gpg): `gpg --decrypt backup.dump.gpg > backup.dump` and enter `BACKUP_PASSPHRASE`.
3. Create a new, empty database (for example a new Neon branch or database), then:
   `pg_restore --no-owner --no-acl --exit-on-error --single-transaction --dbname "<new database URL>" backup.dump`
4. Point `DATABASE_URL` on Render to the restored database. Never restore on top of the live database.

---

## Deployment (Render + Neon, Frankfurt)

The repository contains a Render Blueprint, [`render.yaml`](render.yaml), with two free services in Frankfurt:
- **veva-styles-api**: the Node API (health check `/health`, which does not touch the database)
- **veva-styles**: the React site as a Render Static Site, with a rewrite so `/shop` and `/product/12` work after a refresh

The database is **Neon PostgreSQL** (region: AWS Europe Central 1, Frankfurt); there is no Render database.

1. Render dashboard → **New → Blueprint** → select this repository.
2. Fill in the values Render asks for:
   - `veva-styles-api`: `DATABASE_URL` (Neon connection string), `FRONTEND_URL` (the static site URL), `API_URL` (the API URL), `ADMIN_EMAIL`, `ADMIN_PASSWORD` (12+ characters); for email: `BREVO_API_KEY`, `EMAIL_FROM`, `EMAIL_REPLY_TO`, `STORE_EMAIL`
   - `veva-styles`: `VITE_API_URL` (the API URL)
3. The API refuses to start in production if `JWT_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` or `FRONTEND_URL` is missing or weak.

> The free API sleeps after 15 minutes without traffic. The site shows an "Opening the store" banner and retries automatically while it wakes up. An UptimeRobot ping on `/health` every 10 minutes keeps it awake.

---

## Admin login

There is no default admin password. The admin account is created on start from `ADMIN_EMAIL` / `ADMIN_PASSWORD` if no user with that e-mail exists yet; an existing account is never changed.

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