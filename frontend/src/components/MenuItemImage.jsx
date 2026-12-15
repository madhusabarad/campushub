import { useState } from 'react'
import {
  DEFAULT_MENU_IMAGE,
  getMenuImageCandidates,
  getMenuItemSlug,
} from '../utils/menuImage.js'
import { isAkshayFoodCourtShop } from '../data/akshayImageMap.js'

export { DEFAULT_MENU_IMAGE, getMenuImageCandidates, getMenuItemSlug }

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
  const { cleanSrc, candidates } = getMenuImageCandidates({
    src,
    name,
    alt,
    shopName,
  })
  const sourceKey = `${isAkshay ? 'akshay:' : shopName ? `${shopName}:` : ''}${candidates.join('|')}`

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
