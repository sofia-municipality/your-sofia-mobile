import {useState, useEffect, useCallback} from 'react'
import {fetchSignals} from '../lib/payload'
import {useLatestRequest} from './useLatestRequest'

/**
 * Hook to fetch signal counts for a container reference id (publicNumber).
 * If `initialTotal` and `initialActive` are provided (e.g. from the map viewport
 * fetch which already includes these counts), the fetch is skipped entirely.
 */
export function useContainerSignals(
  containerReferenceId?: string,
  initialCounts?: {initialTotal?: number; initialActive?: number}
) {
  const initialTotal = initialCounts?.initialTotal
  const initialActive = initialCounts?.initialActive
  const hasInitialCounts = initialTotal !== undefined && initialActive !== undefined
  const [total, setTotal] = useState<number | null>(initialTotal ?? null)
  const [active, setActive] = useState<number>(initialActive ?? 0)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const startRequest = useLatestRequest()

  // Another container, or new counts for this one: start over from what was passed in instead of
  // showing the previous container's counts.
  const [countsSource, setCountsSource] = useState({
    containerReferenceId,
    initialTotal,
    initialActive,
  })
  if (
    countsSource.containerReferenceId !== containerReferenceId ||
    countsSource.initialTotal !== initialTotal ||
    countsSource.initialActive !== initialActive
  ) {
    setCountsSource({containerReferenceId, initialTotal, initialActive})
    setTotal(initialTotal ?? null)
    setActive(initialActive ?? 0)
    setLoading(false)
    setError(null)
  }

  const load = useCallback(async () => {
    const isLatest = startRequest()
    if (!containerReferenceId) {
      setTotal(0)
      setActive(0)
      return
    }

    setLoading(true)
    setError(null)

    try {
      const response = await fetchSignals({
        containerReferenceId,
        limit: 1000,
      })
      if (!isLatest()) return

      setTotal(response.totalDocs ?? (response.docs ? response.docs.length : 0))
      const activeCount = (response.docs || []).filter(
        (s) => s.status !== 'resolved' && s.status !== 'rejected'
      ).length
      setActive(activeCount)
    } catch (err) {
      if (!isLatest()) return
      console.error('Error loading container signals:', err)
      setError(err instanceof Error ? err.message : 'Failed to load signals')
      setTotal(0)
      setActive(0)
    } finally {
      if (isLatest()) setLoading(false)
    }
  }, [containerReferenceId, startRequest])

  useEffect(() => {
    if (hasInitialCounts) {
      // The counts were passed in; drop any request still running for a previous container.
      startRequest()
      return
    }
    load()
  }, [load, hasInitialCounts, startRequest])

  return {
    total,
    active,
    loading,
    error,
    refresh: load,
  }
}
