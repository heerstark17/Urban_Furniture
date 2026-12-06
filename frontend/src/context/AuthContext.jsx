import { useEffect, useState } from 'react'
import { AuthContext } from './useAuth'
import api from '../api/client'


export function AuthProvider({ children }) {
  const [token, setToken] = useState(null)
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true
    const stored = localStorage.getItem('authToken')

    if (!stored) {
      setLoading(false)
      return undefined
    }

    setToken(stored)
    api.defaults.headers.common.Authorization = `Bearer ${stored}`

    const storedUser = localStorage.getItem('authUser')
    if (storedUser) {
      try {
        setUser(JSON.parse(storedUser))
      } catch {
        localStorage.removeItem('authUser')
      }
    }

    api
      .get('/auth/me')
      .then((response) => {
        const freshUser = response.data?.user || response.data?.data?.user
        if (active && freshUser) {
          setUser(freshUser)
          localStorage.setItem('authUser', JSON.stringify(freshUser))
        }
      })
      .catch(() => {
        if (!active) return
        setToken(null)
        setUser(null)
        localStorage.removeItem('authToken')
        localStorage.removeItem('authUser')
        delete api.defaults.headers.common.Authorization
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [])

  const login = async (email, password) => {
    const res = await api.post('/auth/login', { email, password })
    const newToken = res.data?.token || res.data?.data?.token
    const newUser = res.data?.user || res.data?.data?.user
    if (newToken) {
      setToken(newToken)
      localStorage.setItem('authToken', newToken)
      api.defaults.headers.common.Authorization = `Bearer ${newToken}`
    }
    if (newUser) {
      setUser(newUser)
      localStorage.setItem('authUser', JSON.stringify(newUser))
    }
    return { token: newToken, user: newUser }
  }

  const logout = () => {
    setToken(null)
    setUser(null)
    localStorage.removeItem('authToken')
    localStorage.removeItem('authUser')
    delete api.defaults.headers.common.Authorization
  }

  return (
    <AuthContext.Provider value={{ token, user, loading, login, logout }}>
      {children}
    </AuthContext.Provider>
  )
}
