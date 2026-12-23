import {useCallback, useEffect, useRef} from 'react'
import {useFocusEffect} from 'expo-router'

/**
 * Calls `refresh` each time the screen comes back into focus, but not on the first focus, when the
 * screen is loading its data anyway.
 *
 * `useFocusEffect` also re-runs its callback whenever the callback changes while the screen is
 * focused. The latest `refresh` is kept in a ref so the focus callback never changes, and a new
 * `refresh` (e.g. after a filter change or a failed request) doesn't trigger an extra load.
 */
export function useRefreshOnFocus(refresh: () => unknown) {
  const refreshRef = useRef(refresh)
  const isFirstFocusRef = useRef(true)

  useEffect(() => {
    refreshRef.current = refresh
  }, [refresh])

  useFocusEffect(
    useCallback(() => {
      if (isFirstFocusRef.current) {
        isFirstFocusRef.current = false
        return
      }
      refreshRef.current()
    }, [])
  )
}
