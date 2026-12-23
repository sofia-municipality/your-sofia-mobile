import {useCallback, useRef} from 'react'

/**
 * For loads that can overlap, when the parameters change or a refresh starts while a request is
 * still running. Call the returned `startRequest()` when a load begins, and apply its results only
 * while the `isLatest()` it returns is true. A slower response for older parameters is then
 * dropped instead of replacing the current one.
 */
export function useLatestRequest() {
  const latestRef = useRef(0)

  return useCallback(() => {
    const request = ++latestRef.current
    return () => request === latestRef.current
  }, [])
}
