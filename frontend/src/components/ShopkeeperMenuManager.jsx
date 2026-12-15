import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Card from './Card'
import Button from './Button'
import Badge from './Badge'
import Input from './Input'
import MenuItemImage from './MenuItemImage'

const EMPTY_FORM = {
  name: '',
  price: '',
  category: '',
  imageUrl: '',
}

const getHeaders = () => {
  const token = localStorage.getItem('campushub_token')

  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  }
}

async function apiRequest(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: {
      ...getHeaders(),
      ...options.headers,
    },
  })

  const result = await response.json().catch(() => ({}))

  if (!response.ok || result.success === false) {
    if (response.status === 401 || response.status === 403) {
      throw new Error(result.message || 'Your session may have expired. Please log in again.')
    }

    throw new Error(result.message || 'Something went wrong. Please try again.')
  }

  return result
}

export default function ShopkeeperMenuManager({ shopName = '' }) {
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [statusMessage, setStatusMessage] = useState('')
  const [formError, setFormError] = useState('')

  const [form, setForm] = useState(EMPTY_FORM)
  const [editingItemId, setEditingItemId] = useState(null)
  const [saving, setSaving] = useState(false)
  const [busyItemId, setBusyItemId] = useState(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [failedPreviewUrl, setFailedPreviewUrl] = useState('')

  const formCardRef = useRef(null)

  const loadMenuItems = useCallback(async () => {
    setLoading(true)
    setError('')

    try {
      const result = await apiRequest('/api/shops/manage/menu')
      setItems(Array.isArray(result.data) ? result.data : [])
    } catch (err) {
      setError(err.message || 'Unable to load menu items.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let ignore = false

    apiRequest('/api/shops/manage/menu')
      .then((result) => {
        if (!ignore) {
          setItems(Array.isArray(result.data) ? result.data : [])
          setLoading(false)
        }
      })
      .catch((err) => {
        if (!ignore) {
          setError(err.message || 'Unable to load menu items.')
          setLoading(false)
        }
      })

    return () => {
      ignore = true
    }
  }, [])

  const trimmedPreviewUrl = form.imageUrl.trim()
  const previewFailed = Boolean(trimmedPreviewUrl) && failedPreviewUrl === trimmedPreviewUrl

  const handleFieldChange = (field) => (event) => {
    const value = event.target.value
    setForm((prev) => ({ ...prev, [field]: value }))
    setFormError('')
    if (field === 'imageUrl') {
      setFailedPreviewUrl('')
    }
  }

  const resetForm = () => {
    setForm(EMPTY_FORM)
    setEditingItemId(null)
    setFormError('')
    setFailedPreviewUrl('')
  }

  const startEditing = (item) => {
    setEditingItemId(item._id)
    setForm({
      name: item.name || '',
      price: item.price !== undefined && item.price !== null ? String(item.price) : '',
      category: item.category || '',
      imageUrl: item.imageUrl || '',
    })
    setFormError('')
    setStatusMessage('')
    setFailedPreviewUrl('')
    formCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    setFormError('')
    setStatusMessage('')

    const trimmedName = form.name.trim()
    const parsedPrice = Number(form.price)

    if (!trimmedName) {
      setFormError('Item name is required.')
      return
    }

    if (form.price === '' || !Number.isFinite(parsedPrice) || parsedPrice < 0) {
      setFormError('Price must be a non-negative number.')
      return
    }

    const payload = {
      name: trimmedName,
      price: parsedPrice,
      category: form.category.trim(),
      imageUrl: form.imageUrl.trim(),
    }

    setSaving(true)

    try {
      if (editingItemId) {
        const result = await apiRequest(`/api/shops/manage/menu/${editingItemId}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        })
        const updatedItem = result.data
        setItems((prev) =>
          prev.map((item) => (item._id === editingItemId ? updatedItem : item))
        )
        setStatusMessage(`Updated "${updatedItem.name}".`)
        resetForm()
      } else {
        const result = await apiRequest('/api/shops/manage/menu', {
          method: 'POST',
          body: JSON.stringify(payload),
        })
        const createdItem = result.data
        setItems((prev) => [createdItem, ...prev])
        setStatusMessage(`Added "${createdItem.name}" to the menu.`)
        resetForm()
      }
    } catch (err) {
      setFormError(err.message || 'Unable to save menu item.')
    } finally {
      setSaving(false)
    }
  }

  const handleToggleAvailability = async (item) => {
    setBusyItemId(item._id)
    setError('')
    setStatusMessage('')

    try {
      const result = await apiRequest(
        `/api/shops/manage/menu/${item._id}/availability`,
        {
          method: 'PATCH',
          body: JSON.stringify({ isAvailable: !item.isAvailable }),
        }
      )
      const updated = result.data
      setItems((prev) =>
        prev.map((entry) => (entry._id === item._id ? updated : entry))
      )
      setStatusMessage(
        `"${updated.name}" marked as ${updated.isAvailable ? 'Available' : 'Unavailable'}.`
      )
    } catch (err) {
      setError(err.message || 'Unable to update item availability.')
    } finally {
      setBusyItemId(null)
    }
  }

  const handleDelete = async (item) => {
    const confirmed = window.confirm(
      `Delete "${item.name}" from your menu? This cannot be undone.`
    )
    if (!confirmed) return

    setBusyItemId(item._id)
    setError('')
    setStatusMessage('')

    try {
      await apiRequest(`/api/shops/manage/menu/${item._id}`, {
        method: 'DELETE',
      })
      setItems((prev) => prev.filter((entry) => entry._id !== item._id))
      if (editingItemId === item._id) {
        resetForm()
      }
      setStatusMessage(`Deleted "${item.name}".`)
    } catch (err) {
      setError(err.message || 'Unable to delete menu item.')
    } finally {
      setBusyItemId(null)
    }
  }

  const filteredItems = useMemo(() => {
    const query = searchQuery.trim().toLowerCase()
    if (!query) return items
    return items.filter(
      (item) =>
        (item.name || '').toLowerCase().includes(query) ||
        (item.category || '').toLowerCase().includes(query)
    )
  }, [items, searchQuery])

  return (
    <div className="space-y-6">
      {/* Add / Edit Menu Item Form */}
      <div ref={formCardRef}>
        <Card
          title={editingItemId ? 'Edit Menu Item' : 'Add Menu Item'}
          subtitle={
            editingItemId
              ? 'Update item details, pricing, or image URL.'
              : `Add a new dish or beverage to ${shopName || 'your shop'}.`
          }
          headerAction={
            editingItemId && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={resetForm}
              >
                Cancel Edit
              </Button>
            )
          }
        >
          <form
            onSubmit={handleSubmit}
            aria-labelledby="menu-form-heading"
            className="space-y-5"
          >
            <h3 id="menu-form-heading" className="sr-only">
              {editingItemId ? 'Edit Menu Item Form' : 'Add Menu Item Form'}
            </h3>

            {formError && (
              <div
                role="alert"
                className="rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm font-medium text-danger"
              >
                {formError}
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <Input
                id="menu-item-name"
                name="name"
                label="Item Name"
                required
                placeholder="e.g., Samosa"
                value={form.name}
                onChange={handleFieldChange('name')}
                disabled={saving}
              />

              <Input
                id="menu-item-price"
                name="price"
                label="Price (₹)"
                type="number"
                inputMode="decimal"
                min="0"
                step="0.01"
                required
                placeholder="e.g., 20"
                value={form.price}
                onChange={handleFieldChange('price')}
                disabled={saving}
              />

              <Input
                id="menu-item-category"
                name="category"
                label="Category"
                placeholder="e.g., Snacks, Beverages"
                value={form.category}
                onChange={handleFieldChange('category')}
                disabled={saving}
                containerClassName="sm:col-span-2 lg:col-span-1"
              />
            </div>

            {/* Image URL Input + Live Preview */}
            <div className="rounded-2xl border border-border bg-background/50 p-4">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
                <div className="flex-1 space-y-2">
                  <Input
                    id="menu-item-image-url"
                    name="imageUrl"
                    label="Image URL"
                    type="url"
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    placeholder="https://images.unsplash.com/photo-..."
                    helperText="Paste a direct image link (HTTPS). Leave blank to show the default dish placeholder."
                    value={form.imageUrl}
                    onChange={handleFieldChange('imageUrl')}
                    disabled={saving}
                  />

                  {trimmedPreviewUrl && (
                    <button
                      type="button"
                      onClick={() => {
                        setForm((prev) => ({ ...prev, imageUrl: '' }))
                        setFailedPreviewUrl('')
                      }}
                      className="cursor-pointer text-xs font-semibold text-primary hover:underline"
                    >
                      Clear Image URL
                    </button>
                  )}
                </div>

                {/* Small Live Preview */}
                <div className="flex items-center gap-3 sm:flex-col sm:items-center sm:w-32 shrink-0">
                  <div className="overflow-hidden rounded-xl border border-border bg-surface-muted shadow-xs">
                    <MenuItemImage
                      src={trimmedPreviewUrl}
                      name={form.name}
                      alt={form.name.trim() || 'Menu item preview'}
                      loading="eager"
                      onLoadError={() => {
                        if (trimmedPreviewUrl) {
                          setFailedPreviewUrl(trimmedPreviewUrl)
                        }
                      }}
                      onLoadSuccess={() => setFailedPreviewUrl('')}
                      className="h-20 w-20 sm:h-24 sm:w-24 rounded-xl object-cover"
                    />
                  </div>
                  <div className="text-left sm:text-center">
                    <p className="text-[11px] font-semibold text-text">
                      Live Preview
                    </p>
                    <p
                      className={`text-[11px] ${
                        previewFailed ? 'text-warning font-medium' : 'text-muted-text'
                      }`}
                    >
                      {!trimmedPreviewUrl
                        ? 'Using placeholder'
                        : previewFailed
                          ? 'Failed to load URL'
                          : 'Image loaded'}
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-3">
              {editingItemId && (
                <Button
                  type="button"
                  variant="outline"
                  size="md"
                  onClick={resetForm}
                  disabled={saving}
                >
                  Cancel
                </Button>
              )}

              <Button
                type="submit"
                variant="primary"
                size="md"
                loading={saving}
                disabled={saving}
              >
                {saving
                  ? 'Saving...'
                  : editingItemId
                    ? 'Save Changes'
                    : 'Add Menu Item'}
              </Button>
            </div>
          </form>
        </Card>
      </div>

      {/* Feedback Alerts */}
      {statusMessage && (
        <div
          role="status"
          className="flex items-center justify-between rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-3 text-sm text-emerald-800 dark:text-emerald-300"
        >
          <span>✓ {statusMessage}</span>
          <button
            type="button"
            onClick={() => setStatusMessage('')}
            className="ml-3 cursor-pointer font-bold hover:underline"
            aria-label="Dismiss notification"
          >
            ×
          </button>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-center justify-between rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger"
        >
          <span>⚠ {error}</span>
          <button
            type="button"
            onClick={() => setError('')}
            className="ml-3 cursor-pointer font-bold hover:underline"
            aria-label="Dismiss error"
          >
            ×
          </button>
        </div>
      )}

      {/* Menu Items List */}
      <Card
        title="Your Menu Items"
        subtitle={`${items.length} total ${items.length === 1 ? 'item' : 'items'} in ${shopName || 'your shop'}`}
        headerAction={
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={loadMenuItems}
            disabled={loading}
          >
            Refresh Menu
          </Button>
        }
      >
        <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <Input
            id="shopkeeper-menu-search"
            type="search"
            placeholder="Search your menu items by name or category..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            containerClassName="w-full sm:max-w-sm"
          />
          <span className="text-xs font-medium text-muted-text">
            Showing {filteredItems.length} of {items.length}
          </span>
        </div>

        {loading ? (
          <div className="py-10 text-center text-sm text-muted-text">
            <div className="mx-auto mb-3 h-7 w-7 animate-spin rounded-full border-2 border-border border-t-primary" />
            Loading menu items...
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border bg-background/40 px-6 py-10 text-center">
            <p className="font-semibold text-text">
              {items.length === 0
                ? 'No menu items added yet'
                : 'No items match your search'}
            </p>
            <p className="mt-1 text-xs text-muted-text">
              {items.length === 0
                ? 'Use the form above to add your first dish or drink.'
                : 'Try a different search keyword or clear the search box.'}
            </p>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {filteredItems.map((item) => {
              const isBusy = busyItemId === item._id
              const isEditing = editingItemId === item._id

              return (
                <article
                  key={item._id}
                  className={`flex flex-col justify-between gap-4 rounded-2xl border p-4 transition-all ${
                    isEditing
                      ? 'border-primary bg-primary/5 ring-1 ring-primary'
                      : 'border-border bg-background/40 hover:border-primary/40'
                  }`}
                >
                  <div className="flex items-start gap-3.5">
                    <MenuItemImage
                      src={item.imageUrl}
                      name={item.name}
                      shopName={shopName}
                      alt={item.name}
                      loading="lazy"
                      className="h-20 w-20 shrink-0 rounded-xl border border-border/60 object-cover"
                    />

                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <h4 className="text-base font-bold text-text truncate">
                          {item.name}
                        </h4>
                        <Badge
                          variant={item.isAvailable ? 'success' : 'danger'}
                          size="sm"
                        >
                          {item.isAvailable ? 'Available' : 'Unavailable'}
                        </Badge>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-primary">
                          ₹{item.price}
                        </span>
                        {item.category && (
                          <Badge variant="default" size="sm">
                            {item.category}
                          </Badge>
                        )}
                      </div>

                      <p className="truncate text-[11px] text-muted-text">
                        {item.imageUrl ? item.imageUrl : 'No image URL set (placeholder)'}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border/70 pt-3">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={isBusy}
                      onClick={() => startEditing(item)}
                    >
                      Edit
                    </Button>

                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={isBusy}
                      onClick={() => handleToggleAvailability(item)}
                    >
                      {item.isAvailable ? 'Mark Unavailable' : 'Mark Available'}
                    </Button>

                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={isBusy}
                      onClick={() => handleDelete(item)}
                      className="border-danger/30 text-danger hover:bg-danger hover:text-white"
                    >
                      Delete
                    </Button>
                  </div>
                </article>
              )
            })}
          </div>
        )}
      </Card>
    </div>
  )
}
