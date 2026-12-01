import { useEffect, useState } from 'react'
import { apiUrl } from '../services/apiConfig'

export default function PaymentProofModal({ order, onClose }) {
  const [imageUrl, setImageUrl] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!order?._id) return

    let cancelled = false
    let objectUrl = ''

    async function loadProof() {
      setLoading(true)
      setError('')
      setImageUrl('')

      try {
        const token = localStorage.getItem('campushub_token')
        const res = await fetch(apiUrl(`/api/orders/${order._id}/payment-proof`), {
          headers: {
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
        })

        if (!res.ok) {
          const payload = await res.json().catch(() => ({}))
          throw new Error(payload.message || 'Unable to load payment proof screenshot.')
        }

        const blob = await res.blob()
        objectUrl = URL.createObjectURL(blob)

        if (!cancelled) {
          setImageUrl(objectUrl)
        } else {
          URL.revokeObjectURL(objectUrl)
        }
      } catch (err) {
        if (!cancelled) {
          setError(err.message || 'Unable to load payment proof screenshot.')
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    loadProof()

    return () => {
      cancelled = true
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl)
      }
    }
  }, [order?._id])

  if (!order) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Payment Proof Screenshot"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl border border-border bg-surface p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between gap-3 border-b border-border pb-3">
          <div>
            <h3 className="text-base font-bold text-text">Payment Proof Screenshot</h3>
            <p className="text-xs text-muted-text">
              Order {order.orderToken || order._id} · UTR:{' '}
              <span className="font-mono font-semibold">{order.paymentUtr || '—'}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-lg border border-border px-3 py-1.5 text-xs font-semibold text-text hover:bg-surface-muted"
          >
            Close
          </button>
        </div>

        <div className="flex min-h-48 items-center justify-center rounded-xl border border-border bg-background/60 p-3">
          {loading && (
            <div className="flex flex-col items-center gap-2 text-xs text-muted-text">
              <span className="h-6 w-6 animate-spin rounded-full border-2 border-primary border-t-transparent" />
              <span>Loading payment screenshot...</span>
            </div>
          )}

          {!loading && error && (
            <p className="text-center text-xs font-medium text-danger">{error}</p>
          )}

          {!loading && !error && imageUrl && (
            <img
              src={imageUrl}
              alt={`UPI payment proof for order ${order.orderToken || order._id}`}
              className="max-h-[70vh] w-auto rounded-lg object-contain"
            />
          )}
        </div>
      </div>
    </div>
  )
}
