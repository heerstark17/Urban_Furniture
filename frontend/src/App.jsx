import { useEffect, useMemo, useState } from 'react'
import {
  BrowserRouter,
  Link,
  Navigate,
  Outlet,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useParams,
} from 'react-router-dom'
import {
  Alert,
  Button,
  Card,
  Col,
  Form,
  Nav,
  Row,
  Spinner,
  Table,
} from 'react-bootstrap'
import { AuthProvider } from './context/AuthContext'
import { useAuth } from './context/useAuth'
import api, { errorMessage } from './api/client'
import TransactionDetail from './components/TransactionDetail'
import CreateModal from './components/CreateModal'
import ContactPortalModal from './components/ContactPortalModal'
import './App.css'

// ─── Helpers ────────────────────────────────────────────────────────────────

const money = (value) =>
  Number(value || 0).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })

const dateOnly = (value) => {
  if (!value) return ''
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return String(value).slice(0, 10)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

const title = (value) =>
  String(value || '')
    .replaceAll('_', ' ')
    .replace(/\b\w/g, (character) => character.toUpperCase())

const unwrap = (value) => value?.data ?? value

const today = () => dateOnly(new Date())

const sectionLabels = {
  dashboard: 'Dashboard',
  contacts: 'Contacts',
  products: 'Products',
  'chart-of-accounts': 'Chart of Accounts',
  taxes: 'Taxes',
  journals: 'Journals',
  'analytic-accounts': 'Analytic Accounts',
  budgets: 'Budgets',
  'journal-entries': 'Journal Entries',
  'sales-orders': 'Sales Orders',
  invoices: 'Customer Invoices',
  'purchase-orders': 'Purchase Orders',
  'vendor-bills': 'Vendor Bills',
  payments: 'Payments',
  'profit-loss': 'Profit & Loss',
  'balance-sheet': 'Balance Sheet',
}

function StatusPill({ status }) {
  const value = String(status || 'unknown').toLowerCase()
  return (
    <span className={`status-pill status-${value}`}>
      <span className="status-dot" aria-hidden="true" />
      {value}
    </span>
  )
}

function ErrorAlert({ error }) {
  if (!error) return null
  return <Alert variant="danger">{error}</Alert>
}

function Loading() {
  return (
    <div className="loading">
      <Spinner animation="border" size="sm" />
      <span>Loading</span>
    </div>
  )
}

function PageHeader({ title: heading, description, children }) {
  return (
    <div className="page-header">
      <div>
        <h2>{heading}</h2>
        {description ? <p className="muted">{description}</p> : null}
      </div>
      {children ? <div className="page-actions">{children}</div> : null}
    </div>
  )
}

// ─── Auth guards ─────────────────────────────────────────────────────────────

function Protected({ children, roles }) {
  const { token, user, loading } = useAuth()
  if (loading) return <Loading />
  if (!token) return <Navigate to="/login" replace />
  if (roles && !roles.includes(user?.role)) {
    return <Navigate to={user?.role === 'contact' ? '/invoices' : '/dashboard'} replace />
  }
  return children
}

// ─── Navigation ──────────────────────────────────────────────────────────────

const navSections = [
  {
    label: 'Overview',
    items: [
      { to: '/dashboard', label: 'Dashboard', icon: 'bi-grid-1x2', roles: ['admin', 'accountant'] },
    ],
  },
  {
    label: 'Transactions',
    items: [
      { to: '/sales-orders', label: 'Sales Orders', icon: 'bi-receipt', roles: ['admin', 'accountant'] },
      { to: '/invoices', label: 'Invoices', icon: 'bi-file-earmark-text', roles: ['admin', 'accountant', 'contact'] },
      { to: '/purchase-orders', label: 'Purchase Orders', icon: 'bi-bag', roles: ['admin', 'accountant'] },
      { to: '/vendor-bills', label: 'Vendor Bills', icon: 'bi-file-earmark-ruled', roles: ['admin', 'accountant', 'contact'] },
      { to: '/payments', label: 'Payments', icon: 'bi-credit-card', roles: ['admin', 'accountant', 'contact'] },
    ],
  },
  {
    label: 'Accounting',
    items: [
      { to: '/journal-entries', label: 'Journal Entries', icon: 'bi-journal-text', roles: ['admin', 'accountant'] },
      { to: '/chart-of-accounts', label: 'Chart of Accounts', icon: 'bi-list-columns', roles: ['admin', 'accountant'] },
      { to: '/taxes', label: 'Taxes', icon: 'bi-percent', roles: ['admin', 'accountant'] },
      { to: '/journals', label: 'Journals', icon: 'bi-book', roles: ['admin', 'accountant'] },
      { to: '/analytic-accounts', label: 'Analytic Accounts', icon: 'bi-diagram-3', roles: ['admin', 'accountant'] },
      { to: '/budgets', label: 'Budgets', icon: 'bi-wallet2', roles: ['admin', 'accountant'] },
    ],
  },
  {
    label: 'Reports',
    items: [
      { to: '/reports/profit-loss', label: 'Profit & Loss', icon: 'bi-graph-up', roles: ['admin', 'accountant'] },
      { to: '/reports/balance-sheet', label: 'Balance Sheet', icon: 'bi-bank', roles: ['admin', 'accountant'] },
      { to: '/reports/budget', label: 'Budget Report', icon: 'bi-bar-chart', roles: ['admin', 'accountant'] },
    ],
  },
  {
    label: 'Directory',
    items: [
      { to: '/contacts', label: 'Contacts', icon: 'bi-people', roles: ['admin', 'accountant'] },
      { to: '/products', label: 'Products', icon: 'bi-box-seam', roles: ['admin', 'accountant'] },
    ],
  },
]

const roleLabels = {
  admin: 'Administrator',
  accountant: 'Accountant',
  contact: 'Client portal',
}

function Sidebar() {
  const { user, logout } = useAuth()
  const location = useLocation()
  const homePath = user?.role === 'contact' ? '/invoices' : '/dashboard'

  const isActive = (to) =>
    location.pathname === to || location.pathname.startsWith(`${to}/`)

  return (
    <aside className="sidebar">
      <Link to={homePath} className="brand" aria-label="Urban Furniture">
        <span className="brand-mark">UF</span>
        <span className="brand-text">
          Urban Furniture
          <small>Accounting Suite</small>
        </span>
      </Link>

      <div className="role-chip">
        <i className="bi bi-person-badge" aria-hidden="true" />
        {roleLabels[user?.role] || user?.role}
      </div>

      <nav className="side-nav" aria-label="Primary navigation">
        {navSections.map((section) => {
          const items = section.items.filter((item) => item.roles.includes(user?.role))
          if (!items.length) return null
          return (
            <div className="nav-section" key={section.label}>
              <div className="nav-label">{section.label}</div>
              <Nav className="nav-stack">
                {items.map((item) => (
                  <Nav.Link
                    as={Link}
                    to={item.to}
                    key={item.to}
                    className={isActive(item.to) ? 'active' : ''}
                  >
                    <i className={`bi ${item.icon}`} aria-hidden="true" />
                    <span>{item.label}</span>
                  </Nav.Link>
                ))}
              </Nav>
            </div>
          )
        })}
      </nav>

      <Button variant="link" className="logout-link" onClick={logout}>
        <i className="bi bi-box-arrow-right" aria-hidden="true" />
        Sign out
      </Button>
    </aside>
  )
}

// ─── Layout ──────────────────────────────────────────────────────────────────

function Layout({ children }) {
  const { user } = useAuth()
  const location = useLocation()

  const segments = location.pathname.split('/').filter(Boolean)
  const section = segments[0] === 'reports' ? segments[1] : segments[0]
  const pageTitle = section ? sectionLabels[section] || title(section) : 'Dashboard'
  const displayName = user?.full_name || user?.fullName || user?.login_id || user?.loginId || user?.email || 'User'

  return (
    <div className="app-shell">
      <Sidebar />
      <main className="main-area">
        <header className="topbar">
          <div className="topbar-inner">
            <div>
              <div className="eyebrow">Operations / Urban Furniture</div>
              <h1>{pageTitle}</h1>
            </div>
            <div className="user-box">
              <div className="avatar">{String(displayName).charAt(0).toUpperCase()}</div>
              <div className="user-meta">
                <strong>{displayName}</strong>
                <small>{roleLabels[user?.role] || user?.role}</small>
              </div>
            </div>
          </div>
        </header>
        <div className="content-wrap">{children}</div>
      </main>
    </div>
  )
}

// ─── Login ───────────────────────────────────────────────────────────────────

function Login() {
  const { token, user, login } = useAuth()
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  if (token) return <Navigate to={user?.role === 'contact' ? '/invoices' : '/dashboard'} replace />

  const handleSubmit = async (event) => {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const session = await login(email.trim(), password)
      navigate(session?.user?.role === 'contact' ? '/invoices' : '/dashboard', { replace: true })
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="login-page">
      <section className="login-panel">
        <Link to="/login" className="brand login-brand">
          <span className="brand-mark">UF</span>
          <span className="brand-text">
            Urban Furniture
            <small>Accounting Suite</small>
          </span>
        </Link>

        <div className="login-heading">
          <p className="eyebrow">Accounting operations</p>
          <h1>Welcome back.</h1>
          <p className="muted">
            Sign in to manage sales, purchasing and financial control.
          </p>
        </div>

        <ErrorAlert error={error} />

        <Form onSubmit={handleSubmit}>
          <Form.Group className="mb-3" controlId="login-email">
            <Form.Label>Email</Form.Label>
            <Form.Control
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="name@company.com"
              autoComplete="username"
              required
            />
          </Form.Group>

          <Form.Group className="mb-4" controlId="login-password">
            <Form.Label>Password</Form.Label>
            <Form.Control
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="••••••••"
              autoComplete="current-password"
              required
            />
          </Form.Group>

          <Button className="btn-ink w-100 primary-action" type="submit" disabled={busy}>
            {busy ? <Spinner animation="border" size="sm" /> : 'Sign in'}
          </Button>
        </Form>

      </section>

      <aside className="login-aside">
        <div className="login-aside-inner">
          <p className="eyebrow">Financial control</p>
          <h2>
            Clarity for every
            <br />
            transaction.
          </h2>
          <p>
            A single ledger for sales, purchasing, payments and budgets.
            Designed with restraint, built for precision.
          </p>
          <div className="login-rule" />
          <div className="login-facts">
            <span>Sales orders</span>
            <span>Invoices</span>
            <span>Vendor bills</span>
            <span>Journals</span>
          </div>
        </div>
      </aside>
    </div>
  )
}

// ─── Dashboard ───────────────────────────────────────────────────────────────

function Dashboard() {
  const { user } = useAuth()
  const [data, setData] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    api
      .get('/dashboard')
      .then((response) => {
        if (active) setData(response.data)
      })
      .catch((err) => {
        if (active) setError(errorMessage(err))
      })
    return () => {
      active = false
    }
  }, [])

  if (!data && !error) return <Loading />

  const metrics = [
    { label: 'Sales', value: data?.total_sales, icon: 'bi-arrow-up-right' },
    { label: 'Purchases', value: data?.total_purchases, icon: 'bi-arrow-down-left' },
    { label: 'Net profit', value: data?.net_profit, icon: 'bi-graph-up', emphasis: true },
    { label: 'Cash & bank', value: data?.total_cash_bank, icon: 'bi-bank' },
    { label: 'Receivables', value: data?.total_receivables, icon: 'bi-inbox' },
    { label: 'Payables', value: data?.total_payables, icon: 'bi-outbox' },
    { label: 'Budget planned', value: data?.budget_planned, icon: 'bi-wallet2' },
    { label: 'Budget committed', value: data?.budget_committed, icon: 'bi-lock' },
  ]

  return (
    <>
      <PageHeader
        title={`Welcome back, ${String(user?.full_name || user?.fullName || 'there').split(' ')[0]}.`}
        description="A live view of the business ledger, updated on every confirmed entry."
      >
        <Button as={Link} to="/sales-orders" className="btn-ink primary-action">
          <i className="bi bi-plus-lg" aria-hidden="true" /> New sales order
        </Button>
      </PageHeader>

      <ErrorAlert error={error} />

      <Row className="g-3">
        {metrics.map((metric) => (
          <Col xs={12} sm={6} xl={3} key={metric.label}>
            <Card className={`metric-card${metric.emphasis ? ' metric-card-dark' : ''}`}>
              <div className="metric-top">
                <small>{metric.label}</small>
                <i className={`bi ${metric.icon}`} aria-hidden="true" />
              </div>
              <strong>{money(metric.value)}</strong>
            </Card>
          </Col>
        ))}
      </Row>

      <div className="dashboard-links">
        <Link to="/invoices" className="quick-link">
          <span>Customer invoices</span>
          <i className="bi bi-arrow-right" aria-hidden="true" />
        </Link>
        <Link to="/reports/profit-loss" className="quick-link">
          <span>Profit &amp; loss</span>
          <i className="bi bi-arrow-right" aria-hidden="true" />
        </Link>
        <Link to="/budgets" className="quick-link">
          <span>Budgets</span>
          <i className="bi bi-arrow-right" aria-hidden="true" />
        </Link>
      </div>
    </>
  )
}

// ─── Master data ─────────────────────────────────────────────────────────────

const resources = {
  contacts: {
    path: '/contacts',
    label: 'Contacts',
    singular: 'Contact',
    columns: [
      { key: 'name', label: 'Name' },
      { key: 'contact_type', label: 'Type' },
      { key: 'email', label: 'Email' },
      { key: 'phone', label: 'Phone' },
      { key: 'city', label: 'City' },
    ],
    createFields: [
      { name: 'name', label: 'Name' },
      { name: 'contactType', label: 'Type', options: ['customer', 'vendor', 'both'] },
      { name: 'email', label: 'Email', type: 'email' },
      { name: 'phone', label: 'Phone' },
      { name: 'city', label: 'City' },
      { name: 'state', label: 'State' },
      { name: 'pincode', label: 'Pincode' },
      { name: 'profileImageUrl', label: 'Profile image URL', required: false, wide: true },
    ],
  },
  products: {
    path: '/products',
    label: 'Products',
    singular: 'Product',
    columns: [
      { key: 'name', label: 'Name' },
      { key: 'product_type', label: 'Type' },
      { key: 'category', label: 'Category' },
      { key: 'sales_price', label: 'Sales price', format: 'money' },
      { key: 'purchase_price', label: 'Purchase price', format: 'money' },
    ],
    createFields: [
      { name: 'name', label: 'Name' },
      { name: 'productType', label: 'Type', options: ['goods', 'service', 'combo'] },
      { name: 'category', label: 'Category', required: false },
      { name: 'salesPrice', label: 'Sales price', type: 'number' },
      { name: 'purchasePrice', label: 'Purchase price', type: 'number' },
      { name: 'imageUrl', hidden: true },
    ],
  },
  'chart-of-accounts': {
    path: '/chart-of-accounts',
    label: 'Chart of Accounts',
    singular: 'Account',
    columns: [
      { key: 'account_code', label: 'Code' },
      { key: 'account_name', label: 'Account name' },
      { key: 'account_type', label: 'Type' },
      { key: 'account_subtype', label: 'Subtype' },
    ],
    createFields: [
      { name: 'accountCode', label: 'Account code' },
      { name: 'accountName', label: 'Account name' },
      { name: 'accountType', label: 'Type', options: ['asset', 'liability', 'expense', 'income', 'capital'] },
      { name: 'accountSubtype', label: 'Subtype', required: false },
    ],
  },
  taxes: {
    path: '/taxes',
    label: 'Taxes',
    singular: 'Tax',
    columns: [
      { key: 'name', label: 'Name' },
      { key: 'rate', label: 'Rate', format: 'percent' },
      { key: 'sales_tax_account_name', label: 'Sales tax account' },
      { key: 'purchase_tax_account_name', label: 'Purchase tax account' },
    ],
    createFields: [
      { name: 'name', label: 'Name' },
      { name: 'rate', label: 'Rate (%)', type: 'number' },
      { name: 'salesTaxAccountId', label: 'Sales tax account', lookup: 'chart-of-accounts', filter: (account) => account.account_type === 'liability' },
      { name: 'purchaseTaxAccountId', label: 'Purchase tax account', lookup: 'chart-of-accounts', filter: (account) => account.account_type === 'asset' },
    ],
  },
  journals: {
    path: '/journals',
    label: 'Journals',
    singular: 'Journal',
    columns: [
      { key: 'journal_name', label: 'Journal' },
      { key: 'journal_type', label: 'Type' },
      { key: 'default_account_name', label: 'Default account' },
    ],
    createFields: [
      { name: 'journalName', label: 'Journal name' },
      { name: 'journalType', label: 'Type', options: ['sales', 'purchase', 'bank', 'cash'] },
      { name: 'defaultAccountId', label: 'Default account', lookup: 'chart-of-accounts', filter: (account) => ['asset', 'liability'].includes(account.account_type) },
    ],
  },
  'analytic-accounts': {
    path: '/analytic-accounts',
    label: 'Analytic Accounts',
    singular: 'Analytic Account',
    columns: [
      { key: 'name', label: 'Name' },
      { key: 'analytic_type', label: 'Type' },
    ],
    createFields: [
      { name: 'name', label: 'Name' },
      { name: 'analyticType', label: 'Type', options: ['income', 'expense'] },
    ],
  },
  budgets: {
    path: '/budgets',
    label: 'Budgets',
    singular: 'Budget',
    columns: [
      { key: 'budget_name', label: 'Budget' },
      { key: 'start_date', label: 'Start', format: 'date' },
      { key: 'end_date', label: 'End', format: 'date' },
      { key: 'responsible_user_name', label: 'Responsible' },
      { key: 'status', label: 'Status', format: 'status' },
    ],
    createFields: [
      { name: 'budgetName', label: 'Budget name' },
      { name: 'startDate', label: 'Start date', type: 'date' },
      { name: 'endDate', label: 'End date', type: 'date' },
      { name: 'responsibleUserId', label: 'Responsible user', lookup: 'users', required: false },
      { name: 'status', label: 'Status', options: ['draft', 'confirmed', 'revised', 'cancelled'], default: 'draft' },
    ],
  },
}

function formatCell(cell, row) {
  const value = row[cell.key]
  if (cell.format === 'status') return <StatusPill status={value} />
  if (value === null || value === undefined || value === '') return '—'
  if (cell.format === 'money') return money(value)
  if (cell.format === 'date') return dateOnly(value)
  if (cell.format === 'percent') return `${Number(value).toFixed(2)}%`
  if (cell.format === 'title') return title(value)
  return value
}

const snakeCase = (value) =>
  value.replace(/[A-Z]/g, (character) => `_${character.toLowerCase()}`)

const initialFromRow = (row, fields) => {
  const initial = {}
  for (const field of fields) {
    const value = row[snakeCase(field.name)]
    if (value !== undefined) initial[field.name] = value
  }
  return initial
}

function CrudPage({ resourceKey }) {
  const config = resources[resourceKey]
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [showCreate, setShowCreate] = useState(false)
  const [editRow, setEditRow] = useState(null)
  const [portalContact, setPortalContact] = useState(null)
  const [portalMap, setPortalMap] = useState({})
  const [query, setQuery] = useState('')

  const loadData = () => {
    setLoading(true)
    setError('')
    api
      .get(config.path)
      .then((response) => setRows(unwrap(response.data) || []))
      .catch((err) => setError(errorMessage(err)))
      .finally(() => setLoading(false))
  }

  const loadPortalUsers = () => {
    if (resourceKey !== 'contacts') return
    api
      .get('/users', { params: { role: 'contact' } })
      .then((response) => {
        const map = {}
        for (const user of unwrap(response.data) || []) {
          if (user.contact_id) map[String(user.contact_id)] = user
        }
        setPortalMap(map)
      })
      .catch(() => setPortalMap({}))
  }

  useEffect(() => {
    loadData()
    loadPortalUsers()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config.path])

  const visibleRows = useMemo(() => {
    const needle = query.trim().toLowerCase()
    if (!needle) return rows
    return rows.filter((row) =>
      Object.values(row).some((value) => String(value ?? '').toLowerCase().includes(needle)),
    )
  }, [rows, query])

  const removeRow = async (row) => {
    if (!window.confirm(`Delete ${config.singular.toLowerCase()} "${row.name || row.account_name || row.journal_name || row.budget_name || row.id}"?`)) {
      return
    }
    setError('')
    try {
      await api.delete(`${config.path}/${row.id}`)
      loadData()
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  return (
    <>
      <PageHeader title={config.label} description={`${rows.length} records`}>
        <div className="search-box">
          <i className="bi bi-search" aria-hidden="true" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search"
            aria-label={`Search ${config.label}`}
          />
        </div>
        {config.createFields ? (
          <Button className="btn-ink primary-action" onClick={() => setShowCreate(true)}>
            <i className="bi bi-plus-lg" aria-hidden="true" /> New
          </Button>
        ) : null}
      </PageHeader>

      {config.createFields ? (
        <CreateModal
          show={showCreate}
          onHide={() => setShowCreate(false)}
          title={`New ${config.singular}`}
          endpoint={config.path}
          fields={config.createFields}
          onSuccess={() => {
            setShowCreate(false)
            loadData()
          }}
        />
      ) : null}

      {config.createFields ? (
        <CreateModal
          show={Boolean(editRow)}
          onHide={() => setEditRow(null)}
          title={`Edit ${config.singular}`}
          endpoint={editRow ? `${config.path}/${editRow.id}` : config.path}
          method="put"
          fields={config.createFields}
          initialData={editRow ? initialFromRow(editRow, config.createFields) : {}}
          submitLabel="Save changes"
          onSuccess={() => {
            setEditRow(null)
            loadData()
          }}
        />
      ) : null}

      {resourceKey === 'contacts' ? (
        <ContactPortalModal
          show={Boolean(portalContact)}
          onHide={() => setPortalContact(null)}
          contact={portalContact}
          onSuccess={() => {
            setPortalContact(null)
            loadPortalUsers()
          }}
        />
      ) : null}

      <ErrorAlert error={error} />

      <Card className="panel-card">
        {loading ? (
          <Loading />
        ) : (
          <div className="table-responsive">
            <Table hover className="data-table">
              <thead>
                <tr>
                  {config.columns.map((column) => (
                    <th key={column.key}>{column.label}</th>
                  ))}
                  <th>Status</th>
                  <th className="action-column" />
                </tr>
              </thead>
              <tbody>
                {visibleRows.length === 0 ? (
                  <tr>
                    <td colSpan={config.columns.length + 2} className="empty">
                      {query ? 'No records match your search.' : 'No records found.'}
                    </td>
                  </tr>
                ) : (
                  visibleRows.map((row) => {
                    const isInactive = row.is_active === false
                    return (
                      <tr key={row.id}>
                        {config.columns.map((column) => (
                          <td key={column.key}>{formatCell(column, row)}</td>
                        ))}
                        <td>
                          <StatusPill status={isInactive ? 'inactive' : 'active'} />
                        </td>
                        <td className="action-column line-actions">
                          {resourceKey === 'contacts' ? (
                            <button
                              type="button"
                              className="icon-button"
                              onClick={() => setPortalContact(row)}
                              disabled={isInactive || Boolean(portalMap[String(row.id)])}
                              aria-label={portalMap[String(row.id)] ? 'Portal access enabled' : 'Create portal access'}
                              title={portalMap[String(row.id)] ? 'Portal access enabled' : 'Create portal access'}
                            >
                              <i
                                className={`bi ${portalMap[String(row.id)] ? 'bi-person-check' : 'bi-person-plus'}`}
                                aria-hidden="true"
                              />
                            </button>
                          ) : null}
                          <button
                            type="button"
                            className="icon-button"
                            onClick={() => setEditRow(row)}
                            disabled={isInactive}
                            aria-label={`Edit ${config.singular}`}
                          >
                            <i className="bi bi-pencil" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            className="icon-button"
                            onClick={() => removeRow(row)}
                            disabled={isInactive}
                            aria-label={`Delete ${config.singular}`}
                          >
                            <i className="bi bi-trash3" aria-hidden="true" />
                          </button>
                        </td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </Table>
          </div>
        )}
      </Card>
    </>
  )
}

// ─── Transaction lists ───────────────────────────────────────────────────────

const transactionPages = {
  'sales-orders': {
    path: '/sales-orders',
    roles: ['admin', 'accountant'],
    label: 'Sales Orders',
    singular: 'Sales Order',
    columns: [
      { key: 'so_number', label: 'Number' },
      { key: 'customer_name', label: 'Customer' },
      { key: 'order_date', label: 'Date', format: 'date' },
      { key: 'status', label: 'Status', format: 'status' },
      { key: 'grand_total', label: 'Total', format: 'money' },
    ],
    createFields: [
      { name: 'soNumber', label: 'Sales order number' },
      { name: 'customerId', label: 'Customer', lookup: 'contacts', filter: (contact) => ['customer', 'both'].includes(contact.contact_type) },
      { name: 'orderDate', label: 'Order date', type: 'date', default: today },
      { name: 'notes', label: 'Notes', required: false },
    ],
  },
  invoices: {
    path: '/invoices',
    roles: ['admin', 'accountant', 'contact'],
    label: 'Customer Invoices',
    singular: 'Invoice',
    columns: [
      { key: 'invoice_number', label: 'Number' },
      { key: 'customer_name', label: 'Customer' },
      { key: 'invoice_date', label: 'Date', format: 'date' },
      { key: 'due_date', label: 'Due', format: 'date' },
      { key: 'status', label: 'Status', format: 'status' },
      { key: 'grand_total', label: 'Total', format: 'money' },
      { key: 'paid_amount', label: 'Paid', format: 'money' },
    ],
    createFields: [
      { name: 'invoiceNumber', label: 'Invoice number' },
      { name: 'customerId', label: 'Customer', lookup: 'contacts', filter: (contact) => ['customer', 'both'].includes(contact.contact_type) },
      { name: 'invoiceDate', label: 'Invoice date', type: 'date', default: today },
      { name: 'dueDate', label: 'Due date', type: 'date', required: false },
      { name: 'reference', label: 'Reference', required: false },
    ],
  },
  'purchase-orders': {
    path: '/purchase-orders',
    roles: ['admin', 'accountant'],
    label: 'Purchase Orders',
    singular: 'Purchase Order',
    columns: [
      { key: 'po_number', label: 'Number' },
      { key: 'vendor_name', label: 'Vendor' },
      { key: 'order_date', label: 'Date', format: 'date' },
      { key: 'status', label: 'Status', format: 'status' },
      { key: 'grand_total', label: 'Total', format: 'money' },
    ],
    createFields: [
      { name: 'poNumber', label: 'Purchase order number' },
      { name: 'vendorId', label: 'Vendor', lookup: 'contacts', filter: (contact) => ['vendor', 'both'].includes(contact.contact_type) },
      { name: 'orderDate', label: 'Order date', type: 'date', default: today },
      { name: 'notes', label: 'Notes', required: false },
    ],
  },
  'vendor-bills': {
    path: '/vendor-bills',
    roles: ['admin', 'accountant', 'contact'],
    label: 'Vendor Bills',
    singular: 'Vendor Bill',
    columns: [
      { key: 'bill_number', label: 'Number' },
      { key: 'vendor_name', label: 'Vendor' },
      { key: 'bill_date', label: 'Date', format: 'date' },
      { key: 'due_date', label: 'Due', format: 'date' },
      { key: 'status', label: 'Status', format: 'status' },
      { key: 'grand_total', label: 'Total', format: 'money' },
      { key: 'paid_amount', label: 'Paid', format: 'money' },
    ],
    createFields: [
      { name: 'billNumber', label: 'Bill number' },
      { name: 'vendorId', label: 'Vendor', lookup: 'contacts', filter: (contact) => ['vendor', 'both'].includes(contact.contact_type) },
      { name: 'billDate', label: 'Bill date', type: 'date', default: today },
      { name: 'dueDate', label: 'Due date', type: 'date', required: false },
      { name: 'reference', label: 'Reference', required: false },
    ],
  },
  payments: {
    path: '/payments',
    roles: ['admin', 'accountant', 'contact'],
    label: 'Payments',
    singular: 'Payment',
    columns: [
      { key: 'payment_number', label: 'Number' },
      { key: 'direction', label: 'Direction' },
      { key: 'method', label: 'Method' },
      { key: 'party', label: 'Party', accessor: (row) => row.customer_name || row.vendor_name || '—' },
      { key: 'document', label: 'Document', accessor: (row) => row.invoice_number || row.bill_number || '—' },
      { key: 'payment_date', label: 'Date', format: 'date' },
      { key: 'amount', label: 'Amount', format: 'money' },
      { key: 'status', label: 'Status', format: 'status' },
    ],
    createFields: [
      { name: 'paymentNumber', label: 'Payment number', default: () => `PAY-${crypto.randomUUID().slice(0, 8)}` },
      { name: 'invoiceId', label: 'Customer invoice', lookup: 'invoices', required: false },
      { name: 'billId', label: 'Vendor bill', lookup: 'vendor-bills', required: false },
      { name: 'customerId', hidden: true },
      { name: 'vendorId', hidden: true },
      { name: 'paymentDate', label: 'Payment date', type: 'date', default: today },
      { name: 'direction', hidden: true },
      { name: 'method', label: 'Method', options: ['bank', 'cash'] },
      { name: 'amount', label: 'Amount', type: 'number' },
      { name: 'reference', label: 'Reference', required: false },
      { name: 'status', label: 'Status', options: ['posted', 'draft'], default: 'posted' },
    ],
  },
  'journal-entries': {
    path: '/journal-entries',
    roles: ['admin', 'accountant'],
    label: 'Journal Entries',
    singular: 'Journal Entry',
    columns: [
      { key: 'entry_number', label: 'Number' },
      { key: 'journal_name', label: 'Journal' },
      { key: 'accounting_date', label: 'Date', format: 'date' },
      { key: 'reference', label: 'Reference' },
      { key: 'source_type', label: 'Source', format: 'title' },
      { key: 'status', label: 'Status', format: 'status' },
    ],
    createFields: [
      { name: 'entryNumber', label: 'Entry number' },
      { name: 'journalId', label: 'Journal', lookup: 'journals' },
      { name: 'accountingDate', label: 'Accounting date', type: 'date', default: today },
      { name: 'reference', label: 'Reference', required: false },
      { name: 'sourceType', label: 'Source', options: ['manual'], default: 'manual' },
    ],
  },
}

function TransactionList({ pageKey }) {
  const config = transactionPages[pageKey]
  const { user } = useAuth()
  const navigate = useNavigate()
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [showCreate, setShowCreate] = useState(false)
  const [query, setQuery] = useState('')

  const canCreate = Boolean(config.createFields) && user?.role !== 'contact'

  const loadData = () => {
    setLoading(true)
    setError('')
    api
      .get(config.path)
      .then((response) => setRows(unwrap(response.data) || []))
      .catch((err) => setError(errorMessage(err)))
      .finally(() => setLoading(false))
  }

  useEffect(() => {
    loadData()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config.path])

  const visibleRows = useMemo(() => {
    const needle = query.trim().toLowerCase()
    if (!needle) return rows
    return rows.filter((row) =>
      config.columns.some((column) => {
        const value = column.accessor ? column.accessor(row) : row[column.key]
        return String(value ?? '').toLowerCase().includes(needle)
      }),
    )
  }, [rows, query, config.columns])

  return (
    <>
      <PageHeader title={config.label} description={`${rows.length} records`}>
        <div className="search-box">
          <i className="bi bi-search" aria-hidden="true" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search"
            aria-label={`Search ${config.label}`}
          />
        </div>
        {canCreate ? (
          <Button className="btn-ink primary-action" onClick={() => setShowCreate(true)}>
            <i className="bi bi-plus-lg" aria-hidden="true" /> New
          </Button>
        ) : null}
      </PageHeader>

      {canCreate ? (
        <CreateModal
          show={showCreate}
          onHide={() => setShowCreate(false)}
          title={`New ${config.singular}`}
          endpoint={config.path}
          fields={config.createFields}
          onSuccess={(newRecord) => {
            setShowCreate(false)
            if (newRecord?.id) navigate(`${config.path}/${newRecord.id}`)
            else loadData()
          }}
        />
      ) : null}

      <ErrorAlert error={error} />

      <Card className="panel-card">
        {loading ? (
          <Loading />
        ) : (
          <div className="table-responsive">
            <Table hover className="data-table">
              <thead>
                <tr>
                  {config.columns.map((column) => (
                    <th key={column.key}>{column.label}</th>
                  ))}
                  <th className="action-column" />
                </tr>
              </thead>
              <tbody>
                {visibleRows.length === 0 ? (
                  <tr>
                    <td colSpan={config.columns.length + 1} className="empty">
                      {query ? 'No records match your search.' : 'No records found.'}
                    </td>
                  </tr>
                ) : (
                  visibleRows.map((row) => (
                    <tr key={row.id}>
                      {config.columns.map((column) => (
                        <td key={column.key}>
                          {column.accessor
                            ? column.accessor(row)
                            : formatCell(column, row)}
                        </td>
                      ))}
                      <td className="action-column">
                        <Link className="row-link" to={`${config.path}/${row.id}`}>
                          Open <i className="bi bi-chevron-right" aria-hidden="true" />
                        </Link>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </Table>
          </div>
        )}
      </Card>
    </>
  )
}

// ─── Reports ─────────────────────────────────────────────────────────────────

function ReportSection({ heading, rows, total, totalLabel }) {
  return (
    <div className="report-section">
      <div className="report-section-head">
        <h3>{heading}</h3>
      </div>
      <Table className="data-table report-table">
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td className="empty" colSpan={2}>
                No activity
              </td>
            </tr>
          ) : (
            rows.map((row, index) => (
              <tr key={row.account_id || row.id || index}>
                <td>
                  <span className="account-code">{row.account_code}</span>
                  {row.account_name}
                </td>
                <td className="text-end">{money(row.amount)}</td>
              </tr>
            ))
          )}
          <tr className="report-total">
            <td>{totalLabel}</td>
            <td className="text-end">{money(total)}</td>
          </tr>
        </tbody>
      </Table>
    </div>
  )
}

function Reports() {
  const { kind } = useParams()
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [filters, setFilters] = useState({ from: '', to: '' })
  const [applied, setApplied] = useState({ from: '', to: '' })

  useEffect(() => {
    let active = true
    setData(null)
    setError('')
    const params = {}
    if (applied.from) params.from = applied.from
    if (applied.to) params.to = applied.to
    api
      .get(`/reports/${kind}`, { params })
      .then((response) => {
        if (active) setData(response.data)
      })
      .catch((err) => {
        if (active) setError(errorMessage(err))
      })
    return () => {
      active = false
    }
  }, [kind, applied])

  const heading = sectionLabels[kind] || title(kind)

  if (!data && !error) return <Loading />

  const applyFilters = (event) => {
    event.preventDefault()
    setApplied({ ...filters })
  }

  return (
    <>
      <PageHeader title={heading} description="Figures are based on posted journal entries.">
        <Form className="report-filters" onSubmit={applyFilters}>
          <Form.Control
            type="date"
            value={filters.from}
            onChange={(event) => setFilters((prev) => ({ ...prev, from: event.target.value }))}
            aria-label="From date"
          />
          <span className="filter-divider">to</span>
          <Form.Control
            type="date"
            value={filters.to}
            onChange={(event) => setFilters((prev) => ({ ...prev, to: event.target.value }))}
            aria-label="To date"
          />
          <Button type="submit" className="btn-outline">
            Apply
          </Button>
        </Form>
      </PageHeader>

      <ErrorAlert error={error} />

      {kind === 'profit-loss' && data ? (
        <>
          <Row className="g-3 mb-4">
            <Col md={4}>
              <Card className="metric-card">
                <small>Total income</small>
                <strong>{money(data.total_income)}</strong>
              </Card>
            </Col>
            <Col md={4}>
              <Card className="metric-card">
                <small>Total expenses</small>
                <strong>{money(data.total_expense)}</strong>
              </Card>
            </Col>
            <Col md={4}>
              <Card className="metric-card metric-card-dark">
                <small>Net profit</small>
                <strong>{money(data.net_profit)}</strong>
              </Card>
            </Col>
          </Row>
          <Card className="panel-card report-card">
            <ReportSection heading="Income" rows={data.income || []} total={data.total_income} totalLabel="Total income" />
            <ReportSection heading="Expenses" rows={data.expenses || []} total={data.total_expense} totalLabel="Total expenses" />
          </Card>
        </>
      ) : null}

      {kind === 'balance-sheet' && data ? (
        <>
          <Row className="g-3 mb-4">
            <Col md={4}>
              <Card className="metric-card">
                <small>Total assets</small>
                <strong>{money(data.total_assets)}</strong>
              </Card>
            </Col>
            <Col md={4}>
              <Card className="metric-card">
                <small>Liabilities &amp; capital</small>
                <strong>{money(data.total_liabilities_and_capital)}</strong>
              </Card>
            </Col>
            <Col md={4}>
              <Card className="metric-card metric-card-dark">
                <small>Net profit</small>
                <strong>{money(data.net_profit)}</strong>
              </Card>
            </Col>
          </Row>
          <Card className="panel-card report-card">
            <ReportSection heading="Assets" rows={data.assets || []} total={data.total_assets} totalLabel="Total assets" />
            <ReportSection heading="Liabilities" rows={data.liabilities || []} total={data.total_liabilities} totalLabel="Total liabilities" />
            <ReportSection heading="Capital" rows={data.capital || []} total={data.total_capital} totalLabel="Total capital" />
            <ReportSection
              heading="Reconciliation"
              rows={[]}
              total={data.total_liabilities_and_capital}
              totalLabel="Liabilities, capital & profit"
            />
          </Card>
        </>
      ) : null}

      {kind === 'budget' && data ? (
        <Card className="panel-card">
          <div className="table-responsive">
            <Table hover className="data-table">
              <thead>
                <tr>
                  <th>Budget</th>
                  <th>Analytic account</th>
                  <th className="text-end">Planned</th>
                  <th className="text-end">Committed</th>
                  <th className="text-end">Achieved</th>
                  <th className="text-end">Remaining</th>
                  <th className="text-end">Variance</th>
                </tr>
              </thead>
              <tbody>
                {(data.budgets || []).length === 0 ? (
                  <tr>
                    <td colSpan={7} className="empty">
                      No budget lines found.
                    </td>
                  </tr>
                ) : (
                  data.budgets.flatMap((budget) =>
                    budget.lines.map((line, index) => (
                      <tr key={`${budget.budget_id}-${line.analytic_account_id}-${index}`}>
                        <td>{index === 0 ? budget.budget_name : ''}</td>
                        <td>{line.analytic_account_name}</td>
                        <td className="text-end">{money(line.planned_amount)}</td>
                        <td className="text-end">{money(line.committed_amount)}</td>
                        <td className="text-end">{money(line.achieved_amount)}</td>
                        <td className="text-end">{money(line.remaining_amount)}</td>
                        <td className="text-end">{money(line.variance)}</td>
                      </tr>
                    )),
                  )
                )}
                <tr className="report-total">
                  <td colSpan={2}>Totals</td>
                  <td className="text-end">{money(data.totals?.planned_amount)}</td>
                  <td className="text-end">{money(data.totals?.committed_amount)}</td>
                  <td className="text-end">{money(data.totals?.achieved_amount)}</td>
                  <td className="text-end">{money(data.totals?.remaining_amount)}</td>
                  <td className="text-end">{money(data.totals?.variance)}</td>
                </tr>
              </tbody>
            </Table>
          </div>
        </Card>
      ) : null}
    </>
  )
}

// ─── Payment detail ──────────────────────────────────────────────────────────

function PaymentDetail() {
  const { id } = useParams()
  const [record, setRecord] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    setLoading(true)
    setError('')
    api
      .get(`/payments/${id}`)
      .then((response) => setRecord(unwrap(response.data)))
      .catch((err) => setError(errorMessage(err)))
      .finally(() => setLoading(false))
  }, [id])

  if (loading) return <Loading />
  if (!record) return <ErrorAlert error={error || 'Payment not found'} />

  const fields = [
    ['Payment number', record.payment_number],
    ['Status', <StatusPill key="payment-status" status={record.status} />],
    ['Direction', record.direction],
    ['Method', record.method],
    ['Amount', money(record.amount)],
    ['Date', dateOnly(record.payment_date)],
    ['Customer', record.customer_name || '—'],
    ['Vendor', record.vendor_name || '—'],
    ['Invoice', record.invoice_number || '—'],
    ['Vendor bill', record.bill_number || '—'],
    ['Reference', record.reference || '—'],
  ]

  return (
    <>
      <PageHeader title={`Payment ${record.payment_number}`} description={`Record #${record.id}`} />
      <ErrorAlert error={error} />
      <Card className="panel-card">
        <Card.Body>
          <Row className="g-4">
            {fields.map(([label, value]) => (
              <Col md={4} sm={6} key={label}>
                <div className="detail-field">
                  <small>{label}</small>
                  <strong>{value}</strong>
                </div>
              </Col>
            ))}
          </Row>
        </Card.Body>
      </Card>
    </>
  )
}

// ─── App ─────────────────────────────────────────────────────────────────────

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route
            path="/"
            element={
              <Protected>
                <Layout>
                  <Outlet />
                </Layout>
              </Protected>
            }
          >
            <Route index element={<Navigate to="/dashboard" replace />} />

            <Route
              path="dashboard"
              element={
                <Protected roles={['admin', 'accountant']}>
                  <Dashboard />
                </Protected>
              }
            />

            {Object.keys(transactionPages).map((key) => (
              <Route
                key={key}
                path={transactionPages[key].path.slice(1)}
                element={
                  <Protected roles={transactionPages[key].roles}>
                    <TransactionList pageKey={key} />
                  </Protected>
                }
              />
            ))}

            <Route
              path="sales-orders/:id"
              element={
                <Protected roles={['admin', 'accountant']}>
                  <TransactionDetail type="sales" />
                </Protected>
              }
            />
            <Route
              path="invoices/:id"
              element={
                <Protected roles={['admin', 'accountant', 'contact']}>
                  <TransactionDetail type="invoice" />
                </Protected>
              }
            />
            <Route
              path="purchase-orders/:id"
              element={
                <Protected roles={['admin', 'accountant']}>
                  <TransactionDetail type="purchase" />
                </Protected>
              }
            />
            <Route
              path="vendor-bills/:id"
              element={
                <Protected roles={['admin', 'accountant', 'contact']}>
                  <TransactionDetail type="bill" />
                </Protected>
              }
            />
            <Route
              path="journal-entries/:id"
              element={
                <Protected roles={['admin', 'accountant']}>
                  <TransactionDetail type="journal" />
                </Protected>
              }
            />
            <Route
              path="payments/:id"
              element={
                <Protected roles={['admin', 'accountant', 'contact']}>
                  <PaymentDetail />
                </Protected>
              }
            />

            {Object.keys(resources).map((key) => (
              <Route
                key={key}
                path={resources[key].path.slice(1)}
                element={
                  <Protected roles={['admin', 'accountant']}>
                    <CrudPage resourceKey={key} />
                  </Protected>
                }
              />
            ))}

            <Route
              path="reports/:kind"
              element={
                <Protected roles={['admin', 'accountant']}>
                  <Reports />
                </Protected>
              }
            />

            <Route path="*" element={<Navigate to="/dashboard" replace />} />
          </Route>
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  )
}
