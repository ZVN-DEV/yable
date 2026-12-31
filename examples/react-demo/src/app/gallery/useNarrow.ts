import { useSyncExternalStore } from 'react'

const query = '(max-width: 760px)'
function subscribe(onChange: () => void) {
  const viewport = window.matchMedia(query)
  viewport.addEventListener('change', onChange)
  return () => viewport.removeEventListener('change', onChange)
}

export function useNarrow() {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false,
  )
}
