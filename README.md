# Urban Furniture Accounting

Urban Furniture is a double-entry accounting app built for the Odoo Hackathon. Staff manage sales, purchasing, payments, journals, and budgets. Customers and vendors use a portal to view their own documents, download PDFs, and record payments.

## Run locally

Use Git, Node.js 24 with npm, and PostgreSQL 16. These are the versions used for the fresh checkout checks. Docker is optional if PostgreSQL is already available.

```bash
git clone https://github.com/heerstark17/Odoo_final_round_UrbanFurniture.git
cd Odoo_final_round_UrbanFurniture
```

If you need a local database, start PostgreSQL with Docker:

```bash
docker run -d --name urban-furniture-db \
  -e POSTGRES_DB=urban_furniture \
  -e POSTGRES_USER=urban \
  -e POSTGRES_PASSWORD=urban_local_dev \
  -p 127.0.0.1:5432:5432 \
  -v urban-furniture-data:/var/lib/postgresql/data \
  postgres:16
```

If port `5432` is already in use, publish a different host port and use that port in `DATABASE_URL`. With an existing PostgreSQL server, create an empty database and use a role with permission to create tables in it.

### Backend

```bash
cd backend
npm ci
cp .env.example .env
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Edit `backend/.env`. Use the generated value for `JWT_SECRET` and adjust the connection string if you use your own PostgreSQL instance.

```dotenv
PORT=5000
DATABASE_URL=postgresql://urban:urban_local_dev@localhost:5432/urban_furniture
JWT_SECRET=replace-with-the-generated-value
```

```bash
npm run db:setup
npm start
```

Use `npm run dev` for automatic backend restarts. `db:setup` creates the schema and seeds demo users, master data, and a sample budget. `npm run db:reset` drops the configured database’s `public` schema before reseeding. Use reset only against disposable data.

### Frontend

Open a second terminal at the repository root:

```bash
cd frontend
npm install
npm run dev
```

The frontend currently uses `npm install` for a fresh checkout because its committed lockfile is missing dependencies declared in `package.json`; `npm ci` fails until the lockfile is regenerated and committed.

- Open [the app](http://localhost:5173).
- The API serves [its health endpoint](http://localhost:5000/api/health) and [its PostgreSQL check](http://localhost:5000/api/health/db).
- Vite proxies `/api` requests to `http://localhost:5000`. If you change the backend port, update the target in [the Vite config](frontend/vite.config.js).

### Demo accounts

Use `Urban@123` as the password for each account. These accounts are for local demo data.

| Role | Email | What to try |
| --- | --- | --- |
| Administrator | `admin001@urbanfurniture.local` | Dashboard, accounting setup, contacts, and transactions |
| Accountant | `accountant001@urbanfurniture.local` | Orders, payments, journals, budgets, and reports |
| Contact | `contact001@example.com` | Own invoices, vendor bills, and payments. The seeded contact is a vendor. |

Staff can create portal access from Contacts. The seed does not create orders, bills, invoices, or payments, so transaction pages can start empty.

## How to test

From the repository root:

```bash
npm --prefix backend test
npm --prefix frontend run lint
npm --prefix frontend run build
```

The backend tests use Node’s built-in runner and cover input validation, exact final payments, overpayments, and draft versus posted payment deletion. They do not require a running PostgreSQL instance. The frontend build writes `frontend/dist/`.

With both servers running, try these flows on a local database:

1. **Sales.** Sign in as an administrator. Create a draft sales order for Nimesh Pathak, add an Office Chair line with Sales Income, confirm the order, then convert it to an invoice. Confirm the invoice and download its PDF. Record a partial payment, then the exact remaining balance. Check that the invoice is marked paid.
2. **Purchasing.** Create a purchase order for Rahul Sharma, add a product line with Purchase Expense, confirm it, and convert it to a bill. Confirm the bill and download its PDF. Sign in as the contact demo user and confirm the bill appears under Vendor Bills.
3. **Accounting.** Open Journal Entries and check that invoice, bill, and payment entries balance. Open Profit & Loss and Balance Sheet after posting. Open Budget Report to see the seeded budget totals.
4. **Access.** Confirm that the contact account only sees its own portal documents and cannot open the staff dashboard.

For a read-only request to the API:

```bash
curl -fsS http://localhost:5000/api/health/db
curl -fsS http://localhost:5000/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"admin001@urbanfurniture.local","password":"Urban@123"}'
```

Copy the `token` from the login response and send it as `Authorization: Bearer YOUR_TOKEN` when calling protected routes.

## Project layout

| Location | Purpose |
| --- | --- |
| [`frontend/src/`](frontend/src/) | React, React Router, Bootstrap, and Axios. `App.jsx` defines the pages and routes. `components/` contains transaction forms and detail views. |
| [`backend/routes/`](backend/routes/) and [`backend/controllers/`](backend/controllers/) | Express route definitions, role checks, and request handlers |
| [`backend/services/`](backend/services/) and [`backend/models/`](backend/models/) | Business rules, PostgreSQL queries, posting, and settlement |
| [`backend/middleware/`](backend/middleware/) | JWT authentication, authorization, and error handling |
| [`backend/sql/`](backend/sql/) | PostgreSQL schema and demo seed data |
| [`backend/test/`](backend/test/) | Backend regression tests |

The browser calls Express through `/api`. Services validate changes and use PostgreSQL transactions for posting and payment settlement. Journal lines each have one positive debit or credit. Posted entries must balance. Payments apply to exactly one invoice or vendor bill, and the linked document becomes paid when posted payments cover its total.

## Database ER diagram

The diagram shows each table and its foreign key relationships. Relationship labels are the foreign key columns on the right-hand table. `journal_entries.source_type` and `source_id` reference invoices, bills, or payments in application logic and do not form database foreign keys. See the [complete PostgreSQL schema](backend/sql/schema.sql) for columns, constraints, triggers, and indexes.

```mermaid
erDiagram
    direction LR
    contacts {
        bigint id PK
    }
    users {
        bigint id PK
    }
    products {
        bigint id PK
    }
    chart_of_accounts {
        bigint id PK
    }
    taxes {
        bigint id PK
    }
    journals {
        bigint id PK
    }
    analytic_accounts {
        bigint id PK
    }
    budgets {
        bigint id PK
    }
    budget_lines {
        bigint id PK
    }
    sales_orders {
        bigint id PK
    }
    sales_order_lines {
        bigint id PK
    }
    customer_invoices {
        bigint id PK
    }
    customer_invoice_lines {
        bigint id PK
    }
    purchase_orders {
        bigint id PK
    }
    purchase_order_lines {
        bigint id PK
    }
    vendor_bills {
        bigint id PK
    }
    vendor_bill_lines {
        bigint id PK
    }
    payments {
        bigint id PK
    }
    journal_entries {
        bigint id PK
    }
    journal_entry_lines {
        bigint id PK
    }
    contacts o|..o| users : contact_id
    chart_of_accounts ||..o{ taxes : sales_tax_account_id
    chart_of_accounts ||..o{ taxes : purchase_tax_account_id
    chart_of_accounts ||..o{ journals : default_account_id
    users o|..o{ budgets : responsible_user_id
    budgets o|..o| budgets : revised_from_id
    users o|..o{ budgets : created_by
    budgets ||..o{ budget_lines : budget_id
    analytic_accounts ||..o{ budget_lines : analytic_account_id
    contacts ||..o{ sales_orders : customer_id
    users o|..o{ sales_orders : created_by
    sales_orders ||..o{ sales_order_lines : sales_order_id
    products ||..o{ sales_order_lines : product_id
    analytic_accounts o|..o{ sales_order_lines : analytic_account_id
    chart_of_accounts o|..o{ sales_order_lines : account_id
    taxes o|..o{ sales_order_lines : tax_id
    sales_orders o|..o| customer_invoices : so_id
    contacts ||..o{ customer_invoices : customer_id
    users o|..o{ customer_invoices : created_by
    customer_invoices ||..o{ customer_invoice_lines : invoice_id
    sales_order_lines o|..o{ customer_invoice_lines : sales_order_line_id
    products ||..o{ customer_invoice_lines : product_id
    analytic_accounts o|..o{ customer_invoice_lines : analytic_account_id
    chart_of_accounts ||..o{ customer_invoice_lines : account_id
    taxes o|..o{ customer_invoice_lines : tax_id
    contacts ||..o{ purchase_orders : vendor_id
    users o|..o{ purchase_orders : created_by
    purchase_orders ||..o{ purchase_order_lines : purchase_order_id
    products ||..o{ purchase_order_lines : product_id
    analytic_accounts o|..o{ purchase_order_lines : analytic_account_id
    chart_of_accounts o|..o{ purchase_order_lines : account_id
    taxes o|..o{ purchase_order_lines : tax_id
    purchase_orders o|..o| vendor_bills : po_id
    contacts ||..o{ vendor_bills : vendor_id
    users o|..o{ vendor_bills : created_by
    vendor_bills ||..o{ vendor_bill_lines : bill_id
    purchase_order_lines o|..o{ vendor_bill_lines : purchase_order_line_id
    products ||..o{ vendor_bill_lines : product_id
    analytic_accounts o|..o{ vendor_bill_lines : analytic_account_id
    chart_of_accounts ||..o{ vendor_bill_lines : account_id
    taxes o|..o{ vendor_bill_lines : tax_id
    contacts o|..o{ payments : customer_id
    customer_invoices o|..o{ payments : invoice_id
    contacts o|..o{ payments : vendor_id
    vendor_bills o|..o{ payments : bill_id
    users o|..o{ payments : created_by
    journals ||..o{ journal_entries : journal_id
    users o|..o{ journal_entries : created_by
    journal_entries ||..o{ journal_entry_lines : journal_entry_id
    chart_of_accounts ||..o{ journal_entry_lines : account_id
    contacts o|..o{ journal_entry_lines : partner_id
    analytic_accounts o|..o{ journal_entry_lines : analytic_account_id
```

## API reference

The default API host is `http://localhost:5000`. Request bodies use JSON and generally use camelCase fields. Database fields in responses generally use snake_case. `:id` and other colon-prefixed segments are record IDs.

Staff means `admin` or `accountant`. Contact access is limited to the signed-in contact’s records. List and detail requests typically return `200`, and create requests return `201`. Errors return a JSON body with `message`, `code`, and `requestId`. Common statuses are `400` for invalid input, `401` for missing or invalid authentication, `403` for insufficient permissions, `404` for missing records, and `409` for conflicts.

| Method | Endpoint | Access | Purpose |
| --- | --- | --- | --- |
| `GET` | `/` | Public | API service info |
| `GET` | `/api/health` | Public | API health |
| `GET` | `/api/health/db` | Public | PostgreSQL health |
| `GET` | `/db-test` | Public | Legacy PostgreSQL health check |
| `POST` | `/api/auth/login` | Public | Sign in with email and password |
| `GET` | `/api/auth/me` | Signed in | Get the current user |
| `GET` | `/api/contacts` | Staff | List records |
| `GET` | `/api/contacts/:id` | Staff + own contact | Get record |
| `POST` | `/api/contacts` | Staff | Create record |
| `PUT` | `/api/contacts/:id` | Staff | Update record |
| `DELETE` | `/api/contacts/:id` | Staff | Delete or archive record |
| `GET` | `/api/products` | Staff | List records |
| `GET` | `/api/products/:id` | Staff | Get record |
| `POST` | `/api/products` | Staff | Create record |
| `PUT` | `/api/products/:id` | Staff | Update record |
| `DELETE` | `/api/products/:id` | Staff | Delete or archive record |
| `GET` | `/api/chart-of-accounts` | Staff | List records |
| `GET` | `/api/chart-of-accounts/:id` | Staff | Get record |
| `POST` | `/api/chart-of-accounts` | Staff | Create record |
| `PUT` | `/api/chart-of-accounts/:id` | Staff | Update record |
| `DELETE` | `/api/chart-of-accounts/:id` | Staff | Delete or archive record |
| `GET` | `/api/taxes` | Staff | List records |
| `GET` | `/api/taxes/:id` | Staff | Get record |
| `POST` | `/api/taxes` | Staff | Create record |
| `PUT` | `/api/taxes/:id` | Staff | Update record |
| `DELETE` | `/api/taxes/:id` | Staff | Delete or archive record |
| `GET` | `/api/journals` | Staff | List records |
| `GET` | `/api/journals/:id` | Staff | Get record |
| `POST` | `/api/journals` | Staff | Create record |
| `PUT` | `/api/journals/:id` | Staff | Update record |
| `DELETE` | `/api/journals/:id` | Staff | Delete or archive record |
| `GET` | `/api/analytic-accounts` | Staff | List records |
| `GET` | `/api/analytic-accounts/:id` | Staff | Get record |
| `POST` | `/api/analytic-accounts` | Staff | Create record |
| `PUT` | `/api/analytic-accounts/:id` | Staff | Update record |
| `DELETE` | `/api/analytic-accounts/:id` | Staff | Delete or archive record |
| `GET` | `/api/budgets` | Staff | List records |
| `POST` | `/api/budgets` | Staff | Create record |
| `GET` | `/api/budgets/:budgetId/lines` | Staff | List lines |
| `POST` | `/api/budgets/:budgetId/lines` | Staff | Create line |
| `GET` | `/api/budgets/:budgetId/lines/:id` | Staff | Get line |
| `PUT` | `/api/budgets/:budgetId/lines/:id` | Staff | Update line |
| `DELETE` | `/api/budgets/:budgetId/lines/:id` | Staff | Delete or archive line |
| `GET` | `/api/budgets/:id` | Staff | Get record |
| `PUT` | `/api/budgets/:id` | Staff | Update record |
| `DELETE` | `/api/budgets/:id` | Staff | Delete or archive record |
| `GET` | `/api/sales-orders` | Staff + own contact | List records |
| `POST` | `/api/sales-orders` | Staff | Create record |
| `GET` | `/api/sales-orders/:salesOrderId/lines` | Staff + own contact | List lines |
| `POST` | `/api/sales-orders/:salesOrderId/lines` | Staff | Create line |
| `GET` | `/api/sales-orders/:salesOrderId/lines/:id` | Staff + own contact | Get line |
| `PUT` | `/api/sales-orders/:salesOrderId/lines/:id` | Staff | Update line |
| `DELETE` | `/api/sales-orders/:salesOrderId/lines/:id` | Staff | Delete or archive line |
| `POST` | `/api/sales-orders/:id/convert-to-invoice` | Staff | Convert a confirmed order to an invoice |
| `GET` | `/api/sales-orders/:id` | Staff + own contact | Get record |
| `PUT` | `/api/sales-orders/:id` | Staff | Update record |
| `DELETE` | `/api/sales-orders/:id` | Staff | Delete or archive record |
| `GET` | `/api/invoices` | Staff + own contact | List records |
| `POST` | `/api/invoices` | Staff | Create record |
| `GET` | `/api/invoices/:invoiceId/lines` | Staff + own contact | List lines |
| `POST` | `/api/invoices/:invoiceId/lines` | Staff | Create line |
| `GET` | `/api/invoices/:invoiceId/lines/:id` | Staff + own contact | Get line |
| `PUT` | `/api/invoices/:invoiceId/lines/:id` | Staff | Update line |
| `DELETE` | `/api/invoices/:invoiceId/lines/:id` | Staff | Delete or archive line |
| `GET` | `/api/invoices/:id/pdf` | Staff + own contact | Download document PDF |
| `GET` | `/api/invoices/:id` | Staff + own contact | Get record |
| `PUT` | `/api/invoices/:id` | Staff | Update record |
| `DELETE` | `/api/invoices/:id` | Staff | Delete or archive record |
| `GET` | `/api/purchase-orders` | Staff + own contact | List records |
| `POST` | `/api/purchase-orders` | Staff | Create record |
| `GET` | `/api/purchase-orders/:purchaseOrderId/lines` | Staff + own contact | List lines |
| `POST` | `/api/purchase-orders/:purchaseOrderId/lines` | Staff | Create line |
| `GET` | `/api/purchase-orders/:purchaseOrderId/lines/:id` | Staff + own contact | Get line |
| `PUT` | `/api/purchase-orders/:purchaseOrderId/lines/:id` | Staff | Update line |
| `DELETE` | `/api/purchase-orders/:purchaseOrderId/lines/:id` | Staff | Delete or archive line |
| `POST` | `/api/purchase-orders/:id/convert-to-bill` | Staff | Convert a confirmed order to a vendor bill |
| `GET` | `/api/purchase-orders/:id` | Staff + own contact | Get record |
| `PUT` | `/api/purchase-orders/:id` | Staff | Update record |
| `DELETE` | `/api/purchase-orders/:id` | Staff | Delete or archive record |
| `GET` | `/api/vendor-bills` | Staff + own contact | List records |
| `POST` | `/api/vendor-bills` | Staff | Create record |
| `GET` | `/api/vendor-bills/:billId/lines` | Staff + own contact | List lines |
| `POST` | `/api/vendor-bills/:billId/lines` | Staff | Create line |
| `GET` | `/api/vendor-bills/:billId/lines/:id` | Staff + own contact | Get line |
| `PUT` | `/api/vendor-bills/:billId/lines/:id` | Staff | Update line |
| `DELETE` | `/api/vendor-bills/:billId/lines/:id` | Staff | Delete or archive line |
| `GET` | `/api/vendor-bills/:id/pdf` | Staff + own contact | Download document PDF |
| `GET` | `/api/vendor-bills/:id` | Staff + own contact | Get record |
| `PUT` | `/api/vendor-bills/:id` | Staff | Update record |
| `DELETE` | `/api/vendor-bills/:id` | Staff | Delete or archive record |
| `GET` | `/api/payments` | Staff + own contact | List records |
| `POST` | `/api/payments` | Staff + own contact | Create record |
| `GET` | `/api/payments/:id` | Staff + own contact | Get record |
| `PUT` | `/api/payments/:id` | Staff | Update record |
| `DELETE` | `/api/payments/:id` | Staff | Delete or archive record |
| `GET` | `/api/journal-entries` | Staff | List records |
| `POST` | `/api/journal-entries` | Staff | Create record |
| `GET` | `/api/journal-entries/:journalEntryId/lines` | Staff | List lines |
| `POST` | `/api/journal-entries/:journalEntryId/lines` | Staff | Create line |
| `GET` | `/api/journal-entries/:journalEntryId/lines/:id` | Staff | Get line |
| `PUT` | `/api/journal-entries/:journalEntryId/lines/:id` | Staff | Update line |
| `DELETE` | `/api/journal-entries/:journalEntryId/lines/:id` | Staff | Delete or archive line |
| `GET` | `/api/journal-entries/:id` | Staff | Get record |
| `PUT` | `/api/journal-entries/:id` | Staff | Update record |
| `DELETE` | `/api/journal-entries/:id` | Staff | Delete or archive record |
| `GET` | `/api/users` | Staff | List active users (optional `role` filter) |
| `POST` | `/api/users` | Staff | Create portal access for a contact |
| `GET` | `/api/reports/profit-loss` | Staff | Profit and loss |
| `GET` | `/api/reports/balance-sheet` | Staff | Balance sheet |
| `GET` | `/api/reports/budget` | Staff | Budget report |
| `GET` | `/api/dashboard` | Staff | Dashboard totals |

### Request fields and filters

Use IDs from the corresponding list endpoints. Dates use `YYYY-MM-DD`. These are the main fields for creating records and advancing workflows. The [service files](backend/services/) define validation, defaults, and allowed status transitions.

| Resource | Main fields or action |
| --- | --- |
| Contacts | `name`, `contactType` (`customer`, `vendor`, `both`), `email`, `phone`, `city`, `state`, `pincode`, `profileImageUrl` |
| Products | `name`, `productType` (`goods`, `service`, `combo`), `salesPrice`, `purchasePrice`, `category`, `imageUrl` |
| Chart of accounts | `accountCode`, `accountName`, `accountType`, `accountSubtype` |
| Taxes | `name`, `rate`, `salesTaxAccountId`, `purchaseTaxAccountId` |
| Journals | `journalName`, `journalType` (`sales`, `purchase`, `bank`, `cash`), `defaultAccountId` |
| Analytic accounts | `name`, `analyticType` (`income`, `expense`) |
| Budgets and lines | Headers use `budgetName`, `startDate`, `endDate`, `status`, `responsibleUserId`, `revisedFromId`. Lines use `analyticAccountId`, `plannedAmount`. |
| Sales and purchase orders | Use `soNumber` and `customerId` for sales, or `poNumber` and `vendorId` for purchasing. Both accept `orderDate` and `notes`. Confirm with `{"status":"confirmed"}` before conversion. |
| Invoices and bills | Use `invoiceNumber`, `customerId`, `invoiceDate` for invoices, or `billNumber`, `vendorId`, `billDate` for bills. Both accept `dueDate` and `reference`. Confirm after adding lines to create the ledger entry. |
| Order, invoice, and bill lines | `productId`, `quantity`, `unitPrice`, `accountId`, `taxId`, `analyticAccountId`. Invoice and bill lines require an account. |
| Payments | `paymentNumber`, either `invoiceId` or `billId`, `amount`, `method` (`bank`, `cash`), `paymentDate`, `reference`, `status`. The API can infer the party and direction from the document. Posted payments cannot be edited or deleted. |
| Journal entries and lines | Create a draft with `entryNumber`, `journalId`, `accountingDate`, and optional `reference`. Add lines with `accountId`, either `debit` or `credit`, and optional `partnerId`, `analyticAccountId`, `description`. Post with `{"status":"posted"}` after balancing. |
| Portal access | `contactId`, `loginId`, `email`, `password`. The user must be linked to an active contact. |
| Dashboard and reports | Optional `from` and `to` dates. The budget report also accepts `budget_id` and `analytic_account_id`. |

## Troubleshooting and deployment

| Symptom | Check |
| --- | --- |
| Backend cannot connect | Verify the PostgreSQL port, database name, and login in `DATABASE_URL`. Run `npm run db:setup` from `backend` and check `/api/health/db`. |
| Frontend loads but requests fail | Check that the backend is running and the Vite proxy points to its port. If making direct cross-origin calls, set `CORS_ORIGINS` to a comma-separated list of the exact browser origins. |
| Demo login fails | Confirm the server uses the database you seeded and enter the email address rather than the short login ID. |
| Document confirmation fails | Check that the draft has lines and that its journal, default account, and configured tax accounts are active. |
| Pages are empty | The seed provides reference data. Follow the manual workflows above to create transaction records. |

The backend also accepts `JWT_EXPIRES_IN` (default `8h`) and `DB_POOL_MAX` (default `10`). For deployment, serve `frontend/dist/` with a fallback to `index.html` for browser routes and send `/api` to Express. Use HTTPS, a dedicated database and secret, and your own user provisioning in place of demo accounts.
