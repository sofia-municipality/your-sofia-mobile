import {useState, useEffect, useCallback} from 'react'
import {fetchWasteContainers} from '../lib/payload'
import type {WasteContainer} from '../types/wasteContainer'
import {useLatestRequest} from './useLatestRequest'

interface UseWasteContainersOptions {
  status?: 'active' | 'full' | 'maintenance' | 'inactive'
  wasteType?: string
}

export function useWasteContainers(options?: UseWasteContainersOptions) {
  const [containers, setContainers] = useState<WasteContainer[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const startRequest = useLatestRequest()

  const loadContainers = useCallback(async () => {
    const isLatest = startRequest()
    try {
      setLoading(true)
      setError(null)
      const response = await fetchWasteContainers({
        ...options,
        limit: 3000, // Increased limit to fetch all containers for map display
      })
      if (isLatest()) setContainers(response.docs)
    } catch (err) {
      if (!isLatest()) return
      console.error('Error loading waste containers:', err)
      setError(err instanceof Error ? err.message : 'Failed to load waste containers')
    } finally {
      if (isLatest()) setLoading(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [options?.status, options?.wasteType, startRequest])

  useEffect(() => {
    loadContainers()
  }, [loadContainers])

  return {
    containers,
    setContainers,
    loading,
    error,
    refresh: loadContainers,
  }
}
