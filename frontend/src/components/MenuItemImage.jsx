import { useState } from 'react'
import {
  DEFAULT_MENU_IMAGE,
  getMenuImageCandidates,
  getMenuItemSlug,
} from '../utils/menuImage'
import {
  getAkshayMenuImage,
  isAkshayFoodCourtShop,
} from '../data/akshayImageMap'

export { DEFAULT_MENU_IMAGE, getMenuImageCandidates, getMenuItemSlug }

const GENERIC_ALT_LABELS = new Set(['menu item', 'menu item preview'])

export default function MenuItemImage({
  src,
  name,
  shopName = '',
  alt = 'Menu item',
  className = '',
  loading = 'lazy',
  onLoadError,
  onLoadSuccess,
}) {
  const isAkshay = isAkshayFoodCourtShop(shopName)
  const resolvedName =
    (typeof name === 'string' && name.trim()) ||
    (typeof alt === 'string' &&
    alt.trim() &&
    !GENERIC_ALT_LABELS.has(alt.trim().toLowerCase())
      ? alt.trim()
      : '')

  const { cleanSrc, candidates: defaultCandidates } = getMenuImageCandidates({
    src,
    name,
    alt,
  })
  const akshaySrc = isAkshay ? getAkshayMenuImage(resolvedName) : ''
  const candidates = isAkshay
    ? akshaySrc
      ? [akshaySrc]
      : []
    : defaultCandidates
  const sourceKey = `${isAkshay ? 'akshay:' : ''}${candidates.join('|')}`

  const [failureState, setFailureState] = useState({ key: '', failed: [] })
  const failedUrls = failureState.key === sourceKey ? failureState.failed : []

  const resolvedSrc =
    candidates.find((candidate) => !failedUrls.includes(candidate)) ||
    DEFAULT_MENU_IMAGE

  const isPlaceholder = resolvedSrc === DEFAULT_MENU_IMAGE

  const handleError = () => {
    if (isPlaceholder) return

    setFailureState((prev) => {
      const currentFailed = prev.key === sourceKey ? prev.failed : []
      if (currentFailed.includes(resolvedSrc)) {
        return prev
      }
      return {
        key: sourceKey,
        failed: [...currentFailed, resolvedSrc],
      }
    })

    if (cleanSrc && resolvedSrc === cleanSrc) {
      onLoadError?.()
    }
  }

  const handleLoad = () => {
    if (!isPlaceholder) {
      onLoadSuccess?.()
    }
  }

  return (
    <img
      src={resolvedSrc}
      alt={alt || name || 'Menu item'}
      loading={loading}
      decoding="async"
      onError={handleError}
      onLoad={handleLoad}
      className={`bg-surface-muted object-cover ${className}`.trim()}
    />
  )
}
