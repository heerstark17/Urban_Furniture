import axios from 'axios'

const api = axios.create({
  baseURL: '/api',
  withCredentials: true,
})

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error.response?.status
    const hadToken = Boolean(localStorage.getItem('authToken'))

    if (status === 401 && hadToken) {
      localStorage.removeItem('authToken')
      localStorage.removeItem('authUser')
      delete api.defaults.headers.common.Authorization
      if (!window.location.pathname.startsWith('/login')) {
        window.location.replace('/login')
      }
    }

    return Promise.reject(error)
  },
)

export function errorMessage(err) {
  if (err.response?.data?.message) return err.response.data.message
  if (err.response?.data?.error) return err.response.data.error
  return err.message || 'An unexpected error occurred'
}

export default api
