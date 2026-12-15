import { useState } from 'react'

export const DEFAULT_MENU_IMAGE = '/menu-placeholder.svg'

export default function MenuItemImage({
  src,
  alt = 'Menu item',
  className = '',
  loading = 'lazy',
  onLoadError,
  onLoadSuccess,
}) {
  const cleanSrc = typeof src === 'string' ? src.trim() : ''
  const [failedSrc, setFailedSrc] = useState(null)

  const hasValidSrc = Boolean(cleanSrc) && failedSrc !== cleanSrc
  const resolvedSrc = hasValidSrc ? cleanSrc : DEFAULT_MENU_IMAGE

  const handleError = () => {
    if (hasValidSrc) {
      setFailedSrc(cleanSrc)
      onLoadError?.()
    }
  }

  const handleLoad = () => {
    if (hasValidSrc) {
      onLoadSuccess?.()
    }
  }

  return (
    <img
      src={resolvedSrc}
      alt={alt || 'Menu item'}
      loading={loading}
      decoding="async"
      onError={handleError}
      onLoad={handleLoad}
      className={`bg-surface-muted object-cover ${className}`.trim()}
    />
  )
}
