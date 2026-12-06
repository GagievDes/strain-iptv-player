import { useEffect, type RefObject } from 'react'

function isTypingTarget(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable
}

function focusableItems(root: HTMLElement, selector: string) {
  return Array.from(root.querySelectorAll<HTMLElement>(selector)).filter(
    (el) => !el.hasAttribute('disabled') && !el.getAttribute('aria-hidden'),
  )
}

/** Arrow keys move focus across buttons the way a TV remote does. */
export function useTvKeys(ref: RefObject<HTMLElement | null>, selector = 'button:not([disabled])') {
  useEffect(() => {
    const root = ref.current
    if (!root) return

    const onKey = (event: KeyboardEvent) => {
      if (isTypingTarget(event.target)) return
      if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown' && event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') {
        return
      }
      if (!(event.target instanceof Node) || !root.contains(event.target)) return

      const items = focusableItems(root, selector)
      if (items.length === 0) return
      const current = document.activeElement instanceof HTMLElement ? document.activeElement : null
      const index = current ? items.indexOf(current) : -1
      if (index < 0) {
        items[0].focus()
        event.preventDefault()
        return
      }

      const rect = items[index].getBoundingClientRect()
      let next = index
      if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
        const step = event.key === 'ArrowRight' ? 1 : -1
        const candidate = index + step
        if (candidate >= 0 && candidate < items.length) {
          const other = items[candidate].getBoundingClientRect()
          if (Math.abs(other.top - rect.top) < 12) next = candidate
        }
      } else {
        const down = event.key === 'ArrowDown'
        const candidates = items
          .map((el, itemIndex) => ({ el, itemIndex, box: el.getBoundingClientRect() }))
          .filter(({ box }) => (down ? box.top > rect.top + 8 : box.bottom < rect.top - 4))
        if (candidates.length === 0) return
        const targetTop = down
          ? Math.min(...candidates.map(({ box }) => box.top))
          : Math.max(...candidates.map(({ box }) => box.top))
        const row = candidates.filter(({ box }) => Math.abs(box.top - targetTop) < 12)
        row.sort(
          (a, b) =>
            Math.abs(a.box.left - rect.left) - Math.abs(b.box.left - rect.left) ||
            a.box.left - b.box.left,
        )
        next = row[0]?.itemIndex ?? index
      }

      if (next !== index) {
        items[next].focus()
        event.preventDefault()
      }
    }

    root.addEventListener('keydown', onKey)
    return () => root.removeEventListener('keydown', onKey)
  }, [ref, selector])
}
