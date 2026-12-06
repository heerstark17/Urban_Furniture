import { useCallback, useEffect, useState } from 'react'
import {
  Alert,
  Button,
  Card,
  Col,
  Row,
  Spinner,
  Table,
} from 'react-bootstrap'
import { Link, useNavigate, useParams } from 'react-router-dom'
import api, { errorMessage } from '../api/client'
import CreateModal from './CreateModal'
import { useAuth } from '../context/useAuth'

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

const today = () => dateOnly(new Date())
const unwrap = (value) => value?.data ?? value

function StatusPill({ status }) {
  const value = String(status || 'unknown').toLowerCase()
  return (
    <span className={`status-pill status-${value}`}>
      <span className="status-dot" aria-hidden="true" />
      {value}
    </span>
  )
}

// ─── Configuration ──────────────────────────────────────────────────────────

const configs = {
  sales: {
    path: '/sales-orders',
    label: 'Sales Order',
    listPath: '/sales-orders',
    numberKey: 'so_number',
    partyKey: 'customer_name',
    partyLabel: 'Customer',
    dateKey: 'order_date',
    dateLabel: 'Order date',
    lineType: 'sales',
    confirmLabel: 'Confirm order',
    convert: { label: 'Create invoice', path: 'convert-to-invoice', target: '/invoices' },
  },
  invoice: {
    path: '/invoices',
    label: 'Invoice',
    listPath: '/invoices',
    numberKey: 'invoice_number',
    partyKey: 'customer_name',
    partyLabel: 'Customer',
    dateKey: 'invoice_date',
    dateLabel: 'Invoice date',
    dueKey: 'due_date',
    lineType: 'sales',
    confirmLabel: 'Confirm invoice',
    pdf: true,
    payment: { direction: 'in', partyKey: 'customer_id', documentKey: 'invoiceId' },
  },
  purchase: {
    path: '/purchase-orders',
    label: 'Purchase Order',
    listPath: '/purchase-orders',
    numberKey: 'po_number',
    partyKey: 'vendor_name',
    partyLabel: 'Vendor',
    dateKey: 'order_date',
    dateLabel: 'Order date',
    lineType: 'purchase',
    confirmLabel: 'Confirm order',
    convert: { label: 'Create vendor bill', path: 'convert-to-bill', target: '/vendor-bills' },
  },
  bill: {
    path: '/vendor-bills',
    label: 'Vendor Bill',
    listPath: '/vendor-bills',
    numberKey: 'bill_number',
    partyKey: 'vendor_name',
    partyLabel: 'Vendor',
    dateKey: 'bill_date',
    dateLabel: 'Bill date',
    dueKey: 'due_date',
    lineType: 'purchase',
    confirmLabel: 'Confirm bill',
    pdf: true,
    payment: { direction: 'out', partyKey: 'vendor_id', documentKey: 'billId' },
  },
  journal: {
    path: '/journal-entries',
    label: 'Journal Entry',
    listPath: '/journal-entries',
    numberKey: 'entry_number',
    dateKey: 'accounting_date',
    dateLabel: 'Accounting date',
    lineType: 'journal',
    postLabel: 'Post entry',
  },
}

const salesLineFields = [
  { name: 'productId', label: 'Product', lookup: 'products' },
  { name: 'accountId', label: 'Income account', lookup: 'chart-of-accounts', filter: (account) => account.account_type === 'income' },
  { name: 'quantity', label: 'Quantity', type: 'number' },
  { name: 'unitPrice', label: 'Unit price', type: 'number' },
  { name: 'taxId', label: 'Tax', lookup: 'taxes', required: false },
  { name: 'analyticAccountId', label: 'Analytic account', lookup: 'analytic-accounts', required: false },
]

const purchaseLineFields = [
  { name: 'productId', label: 'Product', lookup: 'products' },
  { name: 'accountId', label: 'Expense / asset account', lookup: 'chart-of-accounts', filter: (account) => ['expense', 'asset'].includes(account.account_type) },
  { name: 'quantity', label: 'Quantity', type: 'number' },
  { name: 'unitPrice', label: 'Unit price', type: 'number' },
  { name: 'taxId', label: 'Tax', lookup: 'taxes', required: false },
  { name: 'analyticAccountId', label: 'Analytic account', lookup: 'analytic-accounts', required: false },
]

const journalLineFields = [
  { name: 'accountId', label: 'Account', lookup: 'chart-of-accounts' },
  { name: 'partnerId', label: 'Partner', lookup: 'contacts', required: false },
  { name: 'analyticAccountId', label: 'Analytic account', lookup: 'analytic-accounts', required: false },
  { name: 'description', label: 'Description', required: false, wide: true },
  { name: 'debit', label: 'Debit', type: 'number', required: false },
  { name: 'credit', label: 'Credit', type: 'number', required: false },
]

const paymentFields = [
  { name: 'paymentNumber', hidden: true },
  { name: 'invoiceId', hidden: true },
  { name: 'billId', hidden: true },
  { name: 'customerId', hidden: true },
  { name: 'vendorId', hidden: true },
  { name: 'direction', hidden: true },
  { name: 'status', hidden: true },
  { name: 'amount', label: 'Amount', type: 'number' },
  { name: 'paymentDate', label: 'Payment date', type: 'date', default: today },
  { name: 'method', label: 'Method', options: ['bank', 'cash'] },
  { name: 'reference', label: 'Reference', required: false },
]

const lineColumns = {
  sales: [
    { key: 'product_name', label: 'Product' },
    { key: 'quantity', label: 'Qty', format: 'number' },
    { key: 'unit_price', label: 'Unit price', format: 'money' },
    { key: 'tax_name', label: 'Tax' },
    { key: 'line_subtotal', label: 'Subtotal', format: 'money' },
    { key: 'tax_amount', label: 'Tax amount', format: 'money' },
    { key: 'line_total', label: 'Total', format: 'money' },
  ],
  purchase: [
    { key: 'product_name', label: 'Product' },
    { key: 'quantity', label: 'Qty', format: 'number' },
    { key: 'unit_price', label: 'Unit price', format: 'money' },
    { key: 'tax_name', label: 'Tax' },
    { key: 'line_subtotal', label: 'Subtotal', format: 'money' },
    { key: 'tax_amount', label: 'Tax amount', format: 'money' },
    { key: 'line_total', label: 'Total', format: 'money' },
  ],
  journal: [
    { key: 'account_code', label: 'Code' },
    { key: 'account_name', label: 'Account' },
    { key: 'partner_name', label: 'Partner' },
    { key: 'description', label: 'Description' },
    { key: 'debit', label: 'Debit', format: 'money', align: 'end' },
    { key: 'credit', label: 'Credit', format: 'money', align: 'end' },
  ],
}

const lineFields = {
  sales: salesLineFields,
  purchase: purchaseLineFields,
  journal: journalLineFields,
}

function lineInitialData(lineType, line) {
  if (!line) return {}
  if (lineType === 'journal') {
    return {
      accountId: line.account_id,
      partnerId: line.partner_id,
      analyticAccountId: line.analytic_account_id,
      description: line.description,
      debit: Number(line.debit) || 0,
      credit: Number(line.credit) || 0,
    }
  }
  return {
    productId: line.product_id,
    accountId: line.account_id,
    quantity: Number(line.quantity),
    unitPrice: Number(line.unit_price),
    taxId: line.tax_id,
    analyticAccountId: line.analytic_account_id,
  }
}

function lineValue(column, line) {
  const value = line[column.key]
  if (column.format === 'money') return money(value)
  if (column.format === 'number') return Number(value || 0)
  if (value === null || value === undefined || value === '') return '—'
  return value
}

// ─── Component ──────────────────────────────────────────────────────────────

export default function TransactionDetail({ type }) {
  const { id } = useParams()
  const navigate = useNavigate()
  const { user } = useAuth()
  const config = configs[type] || configs.sales
  const canManage = ['admin', 'accountant'].includes(user?.role)

  const [record, setRecord] = useState(null)
  const [lines, setLines] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [actionError, setActionError] = useState('')
  const [busy, setBusy] = useState(false)
  const [lineModal, setLineModal] = useState({ open: false, line: null })
  const [paymentOpen, setPaymentOpen] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const [recordResponse, linesResponse] = await Promise.all([
        api.get(`${config.path}/${id}`),
        api.get(`${config.path}/${id}/lines`),
      ])
      setRecord(unwrap(recordResponse.data))
      setLines(unwrap(linesResponse.data) || [])
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }, [config.path, id])

  useEffect(() => {
    load()
  }, [load])

  if (loading) {
    return (
      <div className="loading">
        <Spinner animation="border" size="sm" />
        <span>Loading</span>
      </div>
    )
  }
  if (error) return <Alert variant="danger">{error}</Alert>
  if (!record) return <Alert variant="warning">Record not found.</Alert>

  const outstanding = (Math.round(Number(record.grand_total || 0) * 100) - Math.round(Number(record.paid_amount || 0) * 100)) / 100
  const isDraft = record.status === 'draft'
  const editable = canManage && isDraft
  const canPay = Boolean(config.payment)
    && record.status === 'confirmed'
    && outstanding > 0
    && (canManage || user?.role === 'contact')
  const number = record[config.numberKey] || `#${record.id}`
  const party = config.partyKey ? record[config.partyKey] : null
  const dueDate = config.dueKey ? record[config.dueKey] : null

  const totalDebit = lines.reduce((total, line) => total + Number(line.debit || 0), 0)
  const totalCredit = lines.reduce((total, line) => total + Number(line.credit || 0), 0)

  const runAction = async (handler) => {
    setBusy(true)
    setActionError('')
    try {
      await handler()
    } catch (err) {
      setActionError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const changeStatus = (status) =>
    runAction(async () => {
      await api.put(`${config.path}/${record.id}`, { status })
      await load()
    })

  const removeRecord = () => {
    if (!window.confirm(`Delete ${config.label.toLowerCase()} ${number}? This cannot be undone.`)) return
    runAction(async () => {
      await api.delete(`${config.path}/${record.id}`)
      navigate(config.listPath)
    })
  }

  const convert = () => {
    if (!window.confirm(`${config.convert.label} from ${number}?`)) return
    runAction(async () => {
      const response = await api.post(`${config.path}/${record.id}/${config.convert.path}`)
      const converted = unwrap(response.data)
      navigate(`${config.convert.target}/${converted.id}`)
    })
  }

  const downloadPdf = () =>
    runAction(async () => {
      const response = await api.get(`${config.path}/${record.id}/pdf`, { responseType: 'blob' })
      const url = URL.createObjectURL(response.data)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = `${number}.pdf`
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      URL.revokeObjectURL(url)
    })

  const deleteLine = (line) => {
    if (!window.confirm('Delete this line?')) return
    runAction(async () => {
      await api.delete(`${config.path}/${record.id}/lines/${line.id}`)
      await load()
    })
  }

  const paymentInitial = config.payment
    ? {
        paymentNumber: `PAY-${number}-${Date.now().toString().slice(-6)}`,
        [config.payment.documentKey]: record.id,
        [config.payment.direction === 'in' ? 'customerId' : 'vendorId']: record[config.payment.partyKey],
        direction: config.payment.direction,
        status: 'posted',
        amount: outstanding > 0 ? outstanding : Number(record.grand_total || 0),
        paymentDate: today(),
      }
    : {}

  const columns = lineColumns[config.lineType]
  const fields = lineFields[config.lineType]

  return (
    <>
      <div className="page-header detail-header">
        <div>
          <div className="breadcrumb">
            <Link to={config.listPath}>{config.label}s</Link>
            <i className="bi bi-chevron-right" aria-hidden="true" />
            <span>{number}</span>
          </div>
          <h2 className="detail-title">
            {number}
            <StatusPill status={record.status} />
          </h2>
          {party ? <p className="muted">{config.partyLabel}: {party}</p> : null}
        </div>

        <div className="page-actions detail-actions">
          {config.pdf ? (
            <Button className="btn-outline" onClick={downloadPdf} disabled={busy}>
              <i className="bi bi-download" aria-hidden="true" /> PDF
            </Button>
          ) : null}

          {canManage && config.convert && record.status === 'confirmed' ? (
            <Button className="btn-ink primary-action" onClick={convert} disabled={busy}>
              <i className="bi bi-arrow-right-circle" aria-hidden="true" /> {config.convert.label}
            </Button>
          ) : null}

          {canPay ? (
            <Button className="btn-ink primary-action" onClick={() => setPaymentOpen(true)} disabled={busy}>
              <i className="bi bi-credit-card" aria-hidden="true" /> Record payment
            </Button>
          ) : null}

          {canManage && isDraft ? (
            <>
              {config.postLabel ? (
                <Button className="btn-ink primary-action" onClick={() => changeStatus('posted')} disabled={busy}>
                  <i className="bi bi-check2" aria-hidden="true" /> {config.postLabel}
                </Button>
              ) : (
                <Button className="btn-ink primary-action" onClick={() => changeStatus('confirmed')} disabled={busy}>
                  <i className="bi bi-check2" aria-hidden="true" /> {config.confirmLabel}
                </Button>
              )}
              <Button className="btn-quiet" onClick={() => changeStatus('cancelled')} disabled={busy}>
                Cancel
              </Button>
              <Button className="btn-quiet" onClick={removeRecord} disabled={busy}>
                Delete
              </Button>
            </>
          ) : null}
        </div>
      </div>

      {actionError ? <Alert variant="danger">{actionError}</Alert> : null}

      <Card className="panel-card detail-summary">
        <Card.Body>
          <Row className="g-4">
            <Col md={3} sm={6}>
              <div className="detail-field">
                <small>{config.dateLabel}</small>
                <strong>{dateOnly(record[config.dateKey]) || '—'}</strong>
              </div>
            </Col>
            {party ? (
              <Col md={3} sm={6}>
                <div className="detail-field">
                  <small>{config.partyLabel}</small>
                  <strong>{party}</strong>
                </div>
              </Col>
            ) : null}
            {dueDate ? (
              <Col md={3} sm={6}>
                <div className="detail-field">
                  <small>Due date</small>
                  <strong>{dateOnly(dueDate) || '—'}</strong>
                </div>
              </Col>
            ) : null}
            {config.lineType === 'journal' ? (
              <Col md={3} sm={6}>
                <div className="detail-field">
                  <small>Journal</small>
                  <strong>{record.journal_name || '—'}</strong>
                </div>
              </Col>
            ) : (
              <Col md={3} sm={6}>
                <div className="detail-field">
                  <small>Reference</small>
                  <strong>{record.reference || '—'}</strong>
                </div>
              </Col>
            )}
            {record.notes ? (
              <Col md={6}>
                <div className="detail-field">
                  <small>Notes</small>
                  <strong>{record.notes}</strong>
                </div>
              </Col>
            ) : null}
          </Row>
        </Card.Body>
      </Card>

      {config.lineType !== 'journal' ? (
        <Row className="g-3 mb-4">
          <Col xs={6} lg={3}>
            <Card className="metric-card">
              <small>Subtotal</small>
              <strong>{money(record.subtotal)}</strong>
            </Card>
          </Col>
          <Col xs={6} lg={3}>
            <Card className="metric-card">
              <small>Tax</small>
              <strong>{money(record.tax_total)}</strong>
            </Card>
          </Col>
          <Col xs={6} lg={3}>
            <Card className="metric-card">
              <small>Total</small>
              <strong>{money(record.grand_total)}</strong>
            </Card>
          </Col>
          <Col xs={6} lg={3}>
            <Card className={`metric-card${outstanding > 0 ? '' : ' metric-card-dark'}`}>
              <small>{record.paid_amount ? 'Outstanding' : 'Balance'}</small>
              <strong>{money(outstanding)}</strong>
            </Card>
          </Col>
        </Row>
      ) : null}

      <Card className="panel-card">
        <Card.Header className="panel-header">
          <h5>Lines</h5>
          {editable ? (
            <Button className="btn-outline" onClick={() => setLineModal({ open: true, line: null })}>
              <i className="bi bi-plus-lg" aria-hidden="true" /> Add line
            </Button>
          ) : null}
        </Card.Header>

        <div className="table-responsive">
          <Table hover className="data-table">
            <thead>
              <tr>
                {columns.map((column) => (
                  <th key={column.key} className={column.align === 'end' ? 'text-end' : ''}>
                    {column.label}
                  </th>
                ))}
                {editable ? <th className="action-column" /> : null}
              </tr>
            </thead>
            <tbody>
              {lines.length === 0 ? (
                <tr>
                  <td colSpan={columns.length + (editable ? 1 : 0)} className="empty">
                    No lines yet.
                  </td>
                </tr>
              ) : (
                lines.map((line) => (
                  <tr key={line.id}>
                    {columns.map((column) => (
                      <td key={column.key} className={column.align === 'end' ? 'text-end' : ''}>
                        {lineValue(column, line)}
                      </td>
                    ))}
                    {editable ? (
                      <td className="action-column line-actions">
                        <button
                          type="button"
                          className="icon-button"
                          onClick={() => setLineModal({ open: true, line })}
                          aria-label="Edit line"
                        >
                          <i className="bi bi-pencil" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          className="icon-button"
                          onClick={() => deleteLine(line)}
                          aria-label="Delete line"
                        >
                          <i className="bi bi-trash3" aria-hidden="true" />
                        </button>
                      </td>
                    ) : null}
                  </tr>
                ))
              )}
            </tbody>
            {config.lineType === 'journal' && lines.length > 0 ? (
              <tfoot>
                <tr className="report-total">
                  <td colSpan={4}>Totals</td>
                  <td className="text-end">{money(totalDebit)}</td>
                  <td className="text-end">{money(totalCredit)}</td>
                  {editable ? <td /> : null}
                </tr>
                <tr>
                  <td colSpan={columns.length + (editable ? 1 : 0)} className="text-end">
                    <span className={`balance-state ${Math.abs(totalDebit - totalCredit) < 0.005 ? 'balanced' : 'unbalanced'}`}>
                      {Math.abs(totalDebit - totalCredit) < 0.005
                        ? 'Balanced'
                        : `Out of balance by ${money(Math.abs(totalDebit - totalCredit))}`}
                    </span>
                  </td>
                </tr>
              </tfoot>
            ) : null}
          </Table>
        </div>
      </Card>

      {editable ? (
        <CreateModal
          show={lineModal.open}
          onHide={() => setLineModal({ open: false, line: null })}
          title={lineModal.line ? 'Edit line' : 'Add line'}
          endpoint={
            lineModal.line
              ? `${config.path}/${record.id}/lines/${lineModal.line.id}`
              : `${config.path}/${record.id}/lines`
          }
          method={lineModal.line ? 'put' : 'post'}
          fields={fields}
          initialData={lineInitialData(config.lineType, lineModal.line)}
          submitLabel={lineModal.line ? 'Update line' : 'Add line'}
          onSuccess={async () => {
            setLineModal({ open: false, line: null })
            await load()
          }}
        />
      ) : null}

      {config.payment ? (
        <CreateModal
          show={paymentOpen}
          onHide={() => setPaymentOpen(false)}
          title={`Record payment for ${number}`}
          endpoint="/payments"
          fields={paymentFields}
          initialData={paymentInitial}
          submitLabel="Post payment"
          onSuccess={async () => {
            setPaymentOpen(false)
            await load()
          }}
        />
      ) : null}
    </>
  )
}
