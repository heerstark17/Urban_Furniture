import { useEffect, useMemo, useState } from 'react'
import { Button, Form, Modal, Spinner } from 'react-bootstrap'
import api, { errorMessage } from '../api/client'

const unwrap = (value) => value?.data ?? value

function optionLabel(option) {
  if (option.invoice_number) {
    return `${option.invoice_number}${option.customer_name ? ` · ${option.customer_name}` : ''}`
  }
  if (option.bill_number) {
    return `${option.bill_number}${option.vendor_name ? ` · ${option.vendor_name}` : ''}`
  }
  if (option.account_code) {
    return `${option.account_code} · ${option.account_name}`
  }
  if (option.contact_type) {
    return `${option.name} (${option.contact_type})`
  }
  return option.name || option.full_name || option.journal_name || option.title || `#${option.id}`
}

export default function CreateModal({
  show,
  onHide,
  title,
  endpoint,
  fields,
  onSuccess,
  method = 'post',
  initialData = {},
  submitLabel = 'Save',
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [data, setData] = useState({})
  const [lookupData, setLookupData] = useState({})

  const lookupFields = useMemo(
    () => fields.filter((field) => field.lookup),
    [fields],
  )

  useEffect(() => {
    if (!show) return
    const initial = { ...initialData }
    for (const field of fields) {
      if (initial[field.name] === undefined && field.default !== undefined) {
        initial[field.name] = typeof field.default === 'function' ? field.default() : field.default
      }
    }
    setData(initial)
    setError('')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [show, fields])

  useEffect(() => {
    if (!show) return
    let active = true

    const loadLookups = async () => {
      const entries = await Promise.all(
        lookupFields.map(async (field) => {
          try {
            const response = await api.get(`/${field.lookup}`)
            const rows = unwrap(response.data) || []
            const activeRows = rows.filter((row) => row.is_active !== false)
            const filtered = field.filter ? activeRows.filter(field.filter) : activeRows
            return [`${field.lookup}:${field.name}`, filtered]
          } catch {
            return [`${field.lookup}:${field.name}`, []]
          }
        }),
      )
      if (active) setLookupData(Object.fromEntries(entries))
    }

    loadLookups()
    return () => {
      active = false
    }
  }, [show, lookupFields])

  const isRequired = (field) => field.required !== false

  const handleChange = (name, value) => {
    setData((previous) => ({ ...previous, [name]: value }))
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const response = await api[method](endpoint, data)
      onSuccess(unwrap(response.data))
      onHide()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const renderField = (field) => {
    const value = data[field.name] ?? ''
    const required = isRequired(field)

    if (field.lookup) {
      const options = lookupData[`${field.lookup}:${field.name}`] || []
      return (
        <Form.Select
          value={value}
          onChange={(event) => handleChange(field.name, event.target.value || null)}
          required={required}
        >
          <option value="">{required ? 'Select…' : 'None'}</option>
          {options.map((option) => (
            <option key={option.id} value={option.id}>
              {optionLabel(option)}
            </option>
          ))}
        </Form.Select>
      )
    }

    if (field.options) {
      return (
        <Form.Select
          value={value}
          onChange={(event) => handleChange(field.name, event.target.value)}
          required={required}
        >
          <option value="">Select…</option>
          {field.options.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </Form.Select>
      )
    }

    if (field.type === 'number') {
      return (
        <Form.Control
          type="number"
          step="0.01"
          min="0"
          value={value}
          onChange={(event) =>
            handleChange(field.name, event.target.value === '' ? null : Number(event.target.value))
          }
          required={required}
        />
      )
    }

    return (
      <Form.Control
        type={field.type || 'text'}
        value={value}
        onChange={(event) => handleChange(field.name, event.target.value)}
        required={required}
      />
    )
  }

  return (
    <Modal show={show} onHide={onHide} centered size="lg">
      <Modal.Header closeButton>
        <Modal.Title>{title}</Modal.Title>
      </Modal.Header>
      <Form onSubmit={handleSubmit}>
        <Modal.Body>
          {error ? <div className="form-error">{error}</div> : null}
          <div className="form-grid">
            {fields
              .filter((field) => !field.hidden)
              .map((field) => (
                <Form.Group key={field.name} className={field.wide ? 'form-field-wide' : ''}>
                  <Form.Label>{field.label}</Form.Label>
                  {renderField(field)}
                </Form.Group>
              ))}
          </div>
        </Modal.Body>
        <Modal.Footer>
          <Button type="button" className="btn-quiet" onClick={onHide} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" className="btn-ink primary-action" disabled={busy}>
            {busy ? <Spinner animation="border" size="sm" /> : submitLabel}
          </Button>
        </Modal.Footer>
      </Form>
    </Modal>
  )
}
