import { useEffect, useState } from 'react'
import { Button, Form, Modal, Spinner } from 'react-bootstrap'
import api, { errorMessage } from '../api/client'

const unwrap = (value) => value?.data ?? value

function defaultLoginId(contact) {
  const email = String(contact?.email || '').trim().toLowerCase()
  const base = email ? email.split('@')[0] : String(contact?.name || '').toLowerCase()
  return base.replace(/[^a-z0-9._-]/g, '').slice(0, 50)
}

export default function ContactPortalModal({ show, onHide, contact, onSuccess }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [loginId, setLoginId] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')

  useEffect(() => {
    if (!show) return
    setLoginId(defaultLoginId(contact))
    setEmail(String(contact?.email || ''))
    setPassword('')
    setError('')
  }, [show, contact])

  const handleSubmit = async (event) => {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const response = await api.post('/users', {
        contactId: contact.id,
        loginId: loginId.trim(),
        email: email.trim(),
        password,
      })
      onSuccess(unwrap(response.data))
      onHide()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal show={show} onHide={onHide} centered>
      <Modal.Header closeButton>
        <Modal.Title>Portal access · {contact?.name}</Modal.Title>
      </Modal.Header>
      <Form onSubmit={handleSubmit}>
        <Modal.Body>
          {error ? <div className="form-error">{error}</div> : null}
          <p className="modal-hint">
            Create a client login so {contact?.name} can sign in to view their own
            invoices and bills and record payments.
          </p>
          <Form.Group className="mb-3">
            <Form.Label>Login ID</Form.Label>
            <Form.Control
              value={loginId}
              onChange={(event) => setLoginId(event.target.value)}
              required
            />
          </Form.Group>
          <Form.Group className="mb-3">
            <Form.Label>Email</Form.Label>
            <Form.Control
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
            />
          </Form.Group>
          <Form.Group>
            <Form.Label>Temporary password</Form.Label>
            <Form.Control
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              minLength={8}
              required
            />
            <Form.Text>At least 8 characters. Share it with the client securely.</Form.Text>
          </Form.Group>
        </Modal.Body>
        <Modal.Footer>
          <Button type="button" className="btn-quiet" onClick={onHide} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" className="btn-ink primary-action" disabled={busy}>
            {busy ? <Spinner animation="border" size="sm" /> : 'Create access'}
          </Button>
        </Modal.Footer>
      </Form>
    </Modal>
  )
}
