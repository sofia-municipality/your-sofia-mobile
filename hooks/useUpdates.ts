import {useCallback, useEffect, useRef, useState} from 'react'
import {useTranslation} from 'react-i18next'
import type {MapBounds} from '@/lib/mapBounds'
import {
  fetchNewsUpdates,
  fetchUpdateSources,
  mapSourcesById,
  mapUpdateMessageToNewsItem,
} from '@/lib/updatesApi'
import type {NewsItem} from '@/types/news'
import {useLatestRequest} from './useLatestRequest'

interface UseUpdatesOptions {
  pushToken?: string | null
  categories?: string[]
  bounds?: MapBounds | null
  zoom?: number
  limit?: number
  enabled?: boolean
  timespanEndGte?: string
}

export function useUpdates(options: UseUpdatesOptions = {}) {
  const FAILURE_COOLDOWN_MS = 15000
  const {i18n} = useTranslation()
  const [news, setNews] = useState<NewsItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const pushToken = options.pushToken ?? null
  const categoriesKey = options.categories?.join('|') ?? ''
  const hasLoadedRef = useRef(false)
  const inFlightRef = useRef(false)
  const lastRequestKeyRef = useRef<string | null>(null)
  const lastFailureKeyRef = useRef<string | null>(null)
  const lastFailureAtRef = useRef<number>(0)
  const startRequest = useLatestRequest()

  const buildRequestKey = useCallback(() => {
    const boundsKey = options.bounds
      ? [
          options.bounds.north.toFixed(5),
          options.bounds.south.toFixed(5),
          options.bounds.east.toFixed(5),
          options.bounds.west.toFixed(5),
        ].join('|')
      : 'no-bounds'
    const zoomKey = typeof options.zoom === 'number' ? options.zoom.toFixed(2) : 'no-zoom'

    return `${pushToken ?? ''}|${categoriesKey}|${boundsKey}|${zoomKey}|${options.timespanEndGte ?? ''}|${i18n.language}`
  }, [
    pushToken,
    categoriesKey,
    i18n.language,
    options.bounds,
    options.zoom,
    options.timespanEndGte,
  ])

  const loadUpdates = useCallback(
    async (force: boolean = false) => {
      if (options.enabled === false || options.bounds === null) {
        // Nothing to load now; a response still on its way is for options no longer shown.
        startRequest()
        inFlightRef.current = false
        setLoading(false)
        return
      }

      const requestKey = buildRequestKey()

      if (!force && inFlightRef.current && lastRequestKeyRef.current === requestKey) {
        return
      }

      if (
        !force &&
        hasLoadedRef.current &&
        lastFailureKeyRef.current === null &&
        lastRequestKeyRef.current === requestKey &&
        !options.bounds
      ) {
        return
      }

      if (
        !force &&
        lastFailureKeyRef.current === requestKey &&
        Date.now() - lastFailureAtRef.current < FAILURE_COOLDOWN_MS
      ) {
        return
      }

      // A newer request (other filters, or a forced refresh) makes this one's response stale.
      const isLatest = startRequest()

      try {
        inFlightRef.current = true
        lastRequestKeyRef.current = requestKey
        const shouldShowBlockingLoading = !hasLoadedRef.current
        if (shouldShowBlockingLoading) {
          setLoading(true)
        }

        setError(null)

        const [messages, sources] = await Promise.all([
          fetchNewsUpdates({
            pushToken: pushToken ?? undefined,
            categories: categoriesKey ? categoriesKey.split('|') : undefined,
            bounds: options.bounds ?? undefined,
            zoom: options.zoom,
            timespanEndGte: options.timespanEndGte,
          }),
          fetchUpdateSources().catch((sourcesError) => {
            console.warn('Error loading update sources metadata:', sourcesError)
            return []
          }),
        ])
        if (!isLatest()) return

        const sourcesById = mapSourcesById(sources)

        const transformed = messages
          .map((message) => mapUpdateMessageToNewsItem(message, i18n.language, sourcesById))
          .slice(0, options.limit ?? messages.length)

        setNews(transformed)
        hasLoadedRef.current = true
        lastFailureKeyRef.current = null
        lastFailureAtRef.current = 0
      } catch (err) {
        if (!isLatest()) return
        console.error('Error loading updates:', err)
        lastFailureKeyRef.current = requestKey
        lastFailureAtRef.current = Date.now()
        setError(err instanceof Error ? err.message : 'Failed to load updates')
      } finally {
        if (isLatest()) {
          inFlightRef.current = false
          setLoading(false)
        }
      }
    },
    [
      options.enabled,
      options.bounds,
      options.zoom,
      options.limit,
      options.timespanEndGte,
      pushToken,
      buildRequestKey,
      FAILURE_COOLDOWN_MS,
      categoriesKey,
      i18n.language,
      startRequest,
    ]
  )

  useEffect(() => {
    loadUpdates()
  }, [loadUpdates])

  const refresh = useCallback(() => {
    return loadUpdates(true)
  }, [loadUpdates])

  return {
    news,
    loading,
    error,
    refresh,
  }
}
