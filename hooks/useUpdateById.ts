import {useCallback, useEffect, useState} from 'react'
import {useTranslation} from 'react-i18next'
import {
  fetchUpdateById,
  fetchUpdateSources,
  mapSourcesById,
  mapUpdateMessageToNewsItem,
} from '@/lib/updatesApi'
import type {NewsItem} from '@/types/news'
import {useLatestRequest} from './useLatestRequest'

export function useUpdateById(id?: string) {
  const {i18n} = useTranslation()
  const [newsItem, setNewsItem] = useState<NewsItem | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const startRequest = useLatestRequest()

  const loadUpdate = useCallback(async () => {
    const isLatest = startRequest()
    if (!id) {
      setNewsItem(null)
      setLoading(false)
      return
    }

    try {
      setLoading(true)
      setError(null)
      const [message, sources] = await Promise.all([
        fetchUpdateById(id),
        fetchUpdateSources().catch((sourcesError) => {
          console.warn('Error loading update sources metadata:', sourcesError)
          return []
        }),
      ])
      if (!isLatest()) return
      const sourcesById = mapSourcesById(sources)
      setNewsItem(mapUpdateMessageToNewsItem(message, i18n.language, sourcesById))
    } catch (err) {
      if (!isLatest()) return
      console.error('Error loading update by id:', err)
      setError(err instanceof Error ? err.message : 'Failed to load update')
      setNewsItem(null)
    } finally {
      if (isLatest()) setLoading(false)
    }
  }, [id, i18n.language, startRequest])

  useEffect(() => {
    loadUpdate()
  }, [loadUpdate])

  return {
    newsItem,
    loading,
    error,
    refresh: loadUpdate,
  }
}
