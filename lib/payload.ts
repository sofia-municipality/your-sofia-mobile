/**
 * Payload CMS API Client
 *
 * Client for fetching content from Payload CMS
 */

import type {WasteContainer, ContainerStatus, CreateContainerInput} from '../types/wasteContainer'
import type {BulkyWasteZone, BulkyWasteZonesFeatureCollection} from '../types/bulkyWasteZone'
import type {Signal, CreateSignalInput} from '../types/signal'
import type {Assignment, CreateAssignmentInput, AssignmentProgress} from '../types/assignment'
import {environmentManager} from './environment'
import type {
  CityDistrict,
  Subscription,
  CreateSubscriptionInput,
  UpdateSubscriptionInput,
} from '../types/subscription'
import type {Mission, MissionsFeedResponse, MissionLevel} from '../types/mission'

export interface CreateMissionInput {
  signal: string
  title: string
  description?: string
  level: MissionLevel
  status: 'draft' | 'open'
  pointsReward: number
  generalInstructions: string
  tasks: Array<{
    title: string
    instructions: string
    acceptanceCriteria: string
    requiresBeforePhoto?: boolean
    requiresAfterPhoto?: boolean
  }>
}

export interface MissionProfileSummary {
  darPoints: number
  contributorLevel: 'beginner' | 'contributor' | 'guardian'
}

const getApiUrl = () => environmentManager.getApiUrl()

// Global auth error handler - will be set by AuthContext
let globalAuthErrorHandler: (() => void) | null = null

export function setAuthErrorHandler(handler: () => void) {
  globalAuthErrorHandler = handler
}

/**
 * Handle API response errors and check for authentication issues
 */
function handleAuthError(response: Response) {
  if (response.status === 401 && globalAuthErrorHandler) {
    console.log('[API] Authentication error detected, triggering logout')
    globalAuthErrorHandler()
  }
}

export interface PayloadNewsItem {
  id: string
  title: string
  description: string
  content?: any // Lexical rich text
  topic: 'festivals' | 'street-closure' | 'city-events' | 'alerts'
  image?:
    | {
        id: string
        url: string
        alt?: string
        filename?: string
        mimeType?: string
        filesize?: number
        width?: number
        height?: number
      }
    | string // Can be populated object or just ID string
  location?: {
    latitude: number
    longitude: number
  }
  status: 'draft' | 'published'
  publishedAt: string
  createdAt: string
  updatedAt: string
}

export interface PayloadResponse<T> {
  docs: T[]
  totalDocs: number
  limit: number
  totalPages: number
  page: number
  pagingCounter: number
  hasPrevPage: boolean
  hasNextPage: boolean
  prevPage: number | null
  nextPage: number | null
}

export async function fetchBulkyWasteZones(signal?: AbortSignal): Promise<BulkyWasteZone[]> {
  const response = await fetch(`${getApiUrl()}/api/bulky-waste-zones`, {signal})

  if (!response.ok) {
    throw new Error(`Failed to fetch bulky waste zones: ${response.statusText}`)
  }

  const data = (await response.json()) as
    | BulkyWasteZonesFeatureCollection
    | {
        docs: Array<{
          id: string | number
          name: string
          info?: string | null
          collectionDaysOfWeek?: string[]
          boundary: BulkyWasteZone['geometry']
        }>
      }

  if ('type' in data && data.type === 'FeatureCollection' && Array.isArray(data.features)) {
    return data.features
      .filter(
        (feature) =>
          feature.type === 'Feature' &&
          Boolean(feature.properties?.id) &&
          (feature.geometry?.type === 'Polygon' || feature.geometry?.type === 'MultiPolygon')
      )
      .map((feature) => ({
        ...feature.properties,
        id: String(feature.properties.id),
        collectionDaysOfWeek: feature.properties.collectionDaysOfWeek ?? [],
        geometry: feature.geometry,
      }))
  }

  if ('docs' in data && Array.isArray(data.docs)) {
    return data.docs
      .filter(
        (zone) =>
          Boolean(zone.id) &&
          (zone.boundary?.type === 'Polygon' || zone.boundary?.type === 'MultiPolygon')
      )
      .map((zone) => ({
        id: String(zone.id),
        name: zone.name,
        info: zone.info,
        collectionDaysOfWeek: zone.collectionDaysOfWeek ?? [],
        geometry: zone.boundary,
      }))
  }

  throw new Error('Invalid bulky waste zones response')
}

/**
 * Fetch news from Payload CMS
 */
export async function fetchNews(options?: {
  locale?: 'bg' | 'en'
  topic?: string
  limit?: number
  page?: number
}): Promise<PayloadResponse<PayloadNewsItem>> {
  const {locale = 'bg', topic, limit = 10, page = 1} = options || {}

  // Build query parameters
  const params = new URLSearchParams({
    locale,
    limit: limit.toString(),
    page: page.toString(),
    depth: '1', // Populate image relationship
    sort: '-publishedAt',
  })

  // Add status filter
  params.append('where[status][equals]', 'published')

  // Add topic filter if specified
  if (topic && topic !== 'all') {
    params.append('where[topic][equals]', topic)
  }

  const url = `${getApiUrl()}/api/news?${params}`
  console.log('[fetchNews] Request URL:', url)

  const response = await fetch(url)
  handleAuthError(response)

  if (!response.ok) {
    throw new Error(`Failed to fetch news: ${response.statusText}`)
  }

  return response.json()
}

/**
 * Fetch a single news item by ID
 */
export async function fetchNewsById(
  id: string,
  locale: 'bg' | 'en' = 'bg'
): Promise<PayloadNewsItem> {
  const response = await fetch(`${getApiUrl()}/api/news/${id}?locale=${locale}`)
  handleAuthError(response)

  if (!response.ok) {
    throw new Error(`Failed to fetch news item: ${response.statusText}`)
  }

  return response.json()
}

/**
 * Fetch media URL
 */
export function getMediaUrl(media: any): string | undefined {
  if (!media) return undefined

  const toAbsoluteUrl = (rawUrl: string): string => {
    if (!rawUrl) return rawUrl

    // Payload can return absolute URLs when serverURL is configured.
    if (/^(?:https?:)?\/\//i.test(rawUrl)) return rawUrl

    const normalizedPath = rawUrl.startsWith('/') ? rawUrl : `/${rawUrl}`
    return `${getApiUrl()}${normalizedPath}`
  }

  if (typeof media === 'string') return toAbsoluteUrl(media)
  if (media.url) return toAbsoluteUrl(media.url)
  return undefined
}

/**
 * Fetch waste containers with aggregated signal counts
 * Uses backend SQL query for efficiency - single database call
 */
export async function fetchContainersWithSignals(options?: {
  limit?: number
  page?: number
  districtId?: number[]
}): Promise<PayloadResponse<WasteContainer & {signalCount: number; activeSignalCount: number}>> {
  const {limit = 1000, page = 1, districtId} = options || {}

  const params = new URLSearchParams({
    limit: limit.toString(),
    page: page.toString(),
    zoom: '16',
  })

  if (districtId && districtId.length > 0) {
    params.set('districtId', districtId.join(','))
  }

  const url = `${getApiUrl()}/api/waste-containers/containers-with-signal-count?${params}`
  console.log('[fetchContainersWithSignals] Request URL:', url)

  const response = await fetch(url)
  handleAuthError(response)

  if (!response.ok) {
    const errorText = await response.text()
    console.error('[fetchContainersWithSignals] Error response:', {
      status: response.status,
      statusText: response.statusText,
      body: errorText,
    })
    throw new Error(`Failed to fetch containers with signals: ${response.statusText}`)
  }

  const data = await response.json()

  // Transform image URLs if present
  if (data.docs) {
    data.docs = data.docs.map((container: any) => ({
      ...container,
      latitude: container.location?.[1],
      longitude: container.location?.[0],
      images:
        container.images?.map((img: any) =>
          typeof img === 'string' ? img : `${getApiUrl()}${img.url}`
        ) || [],
    }))
  }

  return data
}

export interface ContainerCluster {
  type: 'cluster'
  lat: number
  lng: number
  count: number
  dominantStatus: string
  activeSignalCount: number
}

/**
 * Convert a PostgreSQL timestamp string ("2024-01-15 10:30:00.000000+00") to ISO 8601
 * ("2024-01-15T10:30:00.000000Z") using only string operations. Hermes (React Native)
 * cannot parse the space-separated format, but handles T-separated ISO 8601 fine.
 * Already-ISO strings (containing T) are returned unchanged.
 */
function normalizePgTimestamp(val: unknown): unknown {
  if (typeof val !== 'string' || val.includes('T')) return val
  return val.replace(' ', 'T').replace('+00:00', 'Z').replace(/\+00$/, 'Z')
}

/**
 * Fetch server-side clustered container data for a viewport.
 * Returns clusters when zoom < 16, individual markers when zoom >= 16.
 */
export async function fetchContainerClusters(options: {
  zoom: number
  minLat: number
  maxLat: number
  minLng: number
  maxLng: number
  status?: ContainerStatus
  districtId?: number[]
  volumeOptions?: number[]
}): Promise<
  | {type: 'clusters'; docs: ContainerCluster[]; zoom: number}
  | {type: 'markers'; docs: WasteContainer[]; zoom: number}
> {
  const params = new URLSearchParams({
    zoom: String(options.zoom),
    minLat: String(options.minLat),
    maxLat: String(options.maxLat),
    minLng: String(options.minLng),
    maxLng: String(options.maxLng),
  })
  if (options.status) {
    params.set('status', options.status)
  }
  if (options.districtId && options.districtId.length > 0) {
    params.set('districtId', options.districtId.join(','))
  }
  if (options.volumeOptions && options.volumeOptions.length > 0) {
    params.set('volumeOptions', options.volumeOptions.join(','))
  }
  const url = `${getApiUrl()}/api/waste-containers/containers-with-signal-count?${params}`
  const response = await fetch(url)
  if (!response.ok) throw new Error(`Failed to fetch clusters: ${response.statusText}`)
  const data = await response.json()
  if (data.type === 'markers') {
    return {
      ...data,
      docs: (data.docs ?? []).map((doc: any) => ({
        ...doc,
        latitude: Array.isArray(doc.location) ? doc.location[1] : 0,
        longitude: Array.isArray(doc.location) ? doc.location[0] : 0,
        // PostgreSQL returns "2024-01-15 10:30:00.000000+00" (space separator, no colon in tz).
        // Hermes requires the T separator and full HH:MM timezone — fix with string ops only
        // to avoid constructing a Date (which Hermes can't parse from that format).
        createdAt: normalizePgTimestamp(doc.createdAt),
        updatedAt: normalizePgTimestamp(doc.updatedAt),
        lastCleaned: normalizePgTimestamp(doc.lastCleaned),
      })),
    }
  }
  return data
}

// ─── Drinking Fountains ─────────────────────────────────────────────────────

export interface DrinkingFountain {
  id: number
  /** Public identifier (e.g. DF-RTR-0001); used to link signals to this fountain. */
  publicNumber: string | null
  address: string
  latitude: number
  longitude: number
  /** null = no data on whether the fountain works. */
  isActive: boolean | null
  protectionStatus: string | null
  externalLink: string | null
  districtName: string | null
  sourceName: string | null
  statusName: string | null
  ownerName: string | null
  activationName: string | null
  createdAt: string | null
  updatedAt: string | null
}

/** Return the populated relationship's `name`, or null when it's just an id. */
function relName(value: unknown): string | null {
  return value && typeof value === 'object' ? ((value as {name?: string}).name ?? null) : null
}

/**
 * Fetch drinking fountains for the map.
 *
 * Uses the public collection list endpoint (read access is open) rather than the
 * admin-only `/map-data` endpoint. The dataset is small, so we load all fountains
 * in a single request and render them at every zoom level. `depth=1` populates the
 * lookup relationships (status, source, owner, activation type, district) — all of
 * which are publicly readable — so the info card can show their names.
 */
export async function fetchDrinkingFountains(): Promise<DrinkingFountain[]> {
  const params = new URLSearchParams({
    limit: '2000',
    depth: '1',
  })
  const url = `${getApiUrl()}/api/drinking-fountains?${params}`
  const response = await fetch(url)
  handleAuthError(response)

  if (!response.ok) {
    throw new Error(`Failed to fetch drinking fountains: ${response.statusText}`)
  }

  const data = await response.json()
  return (data.docs ?? []).map((doc: any) => ({
    id: doc.id,
    publicNumber: doc.publicNumber ?? null,
    address: doc.address,
    // Payload point fields are stored as [longitude, latitude].
    latitude: Array.isArray(doc.location) ? doc.location[1] : 0,
    longitude: Array.isArray(doc.location) ? doc.location[0] : 0,
    isActive: doc.isActive ?? null,
    protectionStatus: doc.protectionStatus ?? null,
    externalLink: doc.externalLink ?? null,
    districtName: relName(doc.district),
    sourceName: relName(doc.source),
    statusName: relName(doc.status),
    ownerName: relName(doc.owner),
    activationName: relName(doc.activationType),
    createdAt: normalizePgTimestamp(doc.createdAt) as string | null,
    updatedAt: normalizePgTimestamp(doc.updatedAt) as string | null,
  }))
}

/** A row of one of the fountain lookup collections (status, source, …). */
export interface FountainLookup {
  id: number
  name: string
}

async function fetchLookupCollection(slug: string): Promise<FountainLookup[]> {
  const response = await fetch(`${getApiUrl()}/api/${slug}?limit=100&sort=name`)
  if (!response.ok) {
    throw new Error(`Failed to fetch ${slug}: ${response.statusText}`)
  }
  const data = await response.json()
  return (data.docs ?? []).map((doc: any) => ({id: doc.id, name: doc.name}))
}

/** Possible fountain conditions (e.g. "Добро състояние") — publicly readable. */
export function fetchFountainStatuses(): Promise<FountainLookup[]> {
  return fetchLookupCollection('fountain-status')
}

/** Possible water sources (e.g. "Минерална") — publicly readable. */
export function fetchFountainSources(): Promise<FountainLookup[]> {
  return fetchLookupCollection('drinking-fountain-source')
}

export interface CreateDrinkingFountainInput {
  address: string
  location: {latitude: number; longitude: number}
  isActive: boolean
  /** Payload row ids of the lookup relationships. */
  district?: number | string
  source?: number
  status?: number
}

/**
 * Create a new drinking fountain. Requires a city-infrastructure admin account;
 * the backend generates the DF-… publicNumber from the chosen district.
 */
export async function createDrinkingFountain(
  input: CreateDrinkingFountainInput,
  authToken: string
): Promise<DrinkingFountain> {
  const {location, ...rest} = input
  const response = await fetch(`${getApiUrl()}/api/drinking-fountains`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${authToken}`,
    },
    body: JSON.stringify({
      ...rest,
      // Payload point fields expect [longitude, latitude]
      location: [location.longitude, location.latitude],
    }),
  })

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}))
    handleAuthError(response)
    throw new Error(
      errorData.message || `Failed to create drinking fountain: ${response.statusText}`
    )
  }

  const data = await response.json()
  return data.doc
}

/**
 * Fetch waste containers from Payload CMS
 */
export async function fetchWasteContainers(options?: {
  status?: ContainerStatus
  wasteType?: string
  limit?: number
  page?: number
}): Promise<PayloadResponse<WasteContainer>> {
  const {status, wasteType, limit = 3000, page = 1} = options || {}

  // Build query parameters
  const params = new URLSearchParams({
    limit: limit.toString(),
    page: page.toString(),
    depth: '2', // Populate image and observations relationships
  })

  // Add status filter - default to active containers
  if (status) {
    params.append('where[status][equals]', status)
  }

  // Add waste type filter if specified
  if (wasteType) {
    params.append('where[wasteType][equals]', wasteType)
  }

  const url = `${getApiUrl()}/api/waste-containers?${params}`
  console.log('[fetchWasteContainers] Request URL:', url)

  const response = await fetch(url)
  handleAuthError(response)

  if (!response.ok) {
    throw new Error(`Failed to fetch waste containers: ${response.statusText}`)
  }

  const data = await response.json()

  // Transform image URLs only (observations loaded lazily)
  if (data.docs) {
    data.docs = data.docs.map((container: any) => ({
      ...container,
      latitude: container.location?.[1],
      longitude: container.location?.[0],
      image: container.image
        ? {
            ...container.image,
            url: getMediaUrl(container.image),
          }
        : undefined,
    }))
  }

  return data
}

/**
 * Fetch nearby waste containers using PostGIS geospatial query
 * @param location User's current location {latitude, longitude}
 * @param radiusMeters Search radius in meters (default: 500m)
 * @param options Optional filters for status and wasteType
 * @returns Promise with array of nearby containers sorted by distance
 */
export async function fetchNearbyWasteContainers(
  location: {latitude: number; longitude: number},
  radiusMeters: number = 500,
  options?: {
    status?: ContainerStatus
    wasteType?: string
    limit?: number
  }
): Promise<PayloadResponse<WasteContainer & {distance: number}>> {
  const {status, wasteType, limit = 500} = options || {}

  // Build query parameters
  const params = new URLSearchParams({
    latitude: location.latitude.toString(),
    longitude: location.longitude.toString(),
    radius: radiusMeters.toString(),
    limit: limit.toString(),
  })

  // Add optional filters
  if (status) {
    params.append('status', status)
  }

  if (wasteType) {
    params.append('wasteType', wasteType)
  }

  const url = `${getApiUrl()}/api/waste-containers/nearby?${params}`
  console.log('[fetchNearbyWasteContainers] Request URL:', url)

  const response = await fetch(url)
  handleAuthError(response)

  if (!response.ok) {
    const errorText = await response.text()
    console.error('[fetchNearbyWasteContainers] Error response:', {
      status: response.status,
      statusText: response.statusText,
      body: errorText,
    })
    throw new Error(
      `Failed to fetch nearby waste containers: ${response.statusText} - ${errorText}`
    )
  }

  const data = await response.json()

  // Transform image URLs if present
  if (data.docs) {
    data.docs = data.docs.map((container: any) => ({
      ...container,
      latitude: container.location?.[1],
      longitude: container.location?.[0],
      image: container.image
        ? {
            ...container.image,
            url: getMediaUrl(container.image),
          }
        : undefined,
    }))
  }

  return data
}

/**
 * Fetch a single waste container by ID with latest observation
 */
export async function fetchWasteContainerById(id: string): Promise<WasteContainer> {
  const response = await fetch(`${getApiUrl()}/api/waste-containers/${id}?depth=1`)
  handleAuthError(response)

  if (!response.ok) {
    throw new Error(`Failed to fetch waste container: ${response.statusText}`)
  }

  const container = await response.json()

  // Transform image URL
  if (container.image) {
    container.image = {
      ...container.image,
      url: getMediaUrl(container.image),
    }
  }

  container.latitude = container.location?.[1]
  container.longitude = container.location?.[0]

  // Fetch latest observation with photo for this container
  try {
    const obsResponse = await fetch(
      `${getApiUrl()}/api/waste-container-observations?where[container][equals]=${container.id}&sort=-cleanedAt&limit=1&depth=1`
    )
    if (obsResponse.ok) {
      const obsData = await obsResponse.json()
      if (obsData.docs && obsData.docs.length > 0 && obsData.docs[0].photo) {
        container.lastCleanedPhoto = {
          url: getMediaUrl(obsData.docs[0].photo),
          alt: obsData.docs[0].photo.alt,
        }
      }
    }
  } catch (error) {
    console.error('Error fetching observation photo:', error)
  }

  return container
}

/**
 * Clean a waste container (mark signals as resolved and set status to active)
 * Requires authentication token
 */
export async function cleanContainer(
  containerId: string | number,
  authToken: string,
  photo?: {uri: string; type: string; name: string},
  notes?: string
): Promise<{
  success: boolean
  container: WasteContainer
  resolvedSignals: number
  observationId?: string
}> {
  const formData = new FormData()

  if (photo) {
    // Append photo as a proper file object for React Native
    formData.append('photo', {
      uri: photo.uri,
      type: photo.type,
      name: photo.name,
    } as any)
  } else {
    // Add an empty placeholder to ensure FormData has content
    formData.append('_empty', '')
  }

  if (notes) {
    formData.append('notes', notes)
  }

  const response = await fetch(`${getApiUrl()}/api/waste-containers/${containerId}/clean`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${authToken}`,
      // Don't set Content-Type - let fetch set it automatically with boundary
    },
    body: formData,
  })

  if (!response.ok) {
    handleAuthError(response)
    const errorData = await response.json().catch(() => ({}))
    throw new Error(errorData.message || `Failed to clean container: ${response.statusText}`)
  }

  return response.json()
}

/**
 * Fetch signals from Payload CMS
 */
export async function fetchSignals(options?: {
  status?: string
  category?: string
  limit?: number
  page?: number
  reporterUniqueId?: string
  reporterUserId?: number
  containerReferenceId?: string
}): Promise<PayloadResponse<Signal>> {
  const {
    status,
    category,
    limit = 20,
    page = 1,
    reporterUniqueId,
    reporterUserId,
    containerReferenceId,
  } = options || {}

  // Build query parameters
  const params = new URLSearchParams({
    limit: limit.toString(),
    page: page.toString(),
    depth: '1', // Populate image relationship
    sort: '-createdAt',
  })

  // Add status filter if specified
  if (status) {
    params.append('where[status][equals]', status)
  }

  // Add category filter if specified
  if (category) {
    params.append('where[category][equals]', category)
  }

  // Add reporterUniqueId filter if specified
  if (reporterUniqueId) {
    params.append('where[reporterUniqueId][equals]', reporterUniqueId)
  }

  // Add reporterUserId filter if specified
  if (reporterUserId !== undefined) {
    params.append('where[reporter][equals]', String(reporterUserId))
  }

  // Add container reference ID filter if specified
  if (containerReferenceId) {
    params.append('where[cityObject.referenceId][equals]', containerReferenceId)
  }

  const url = `${getApiUrl()}/api/signals?${params}`
  console.log('[fetchSignals] Request URL:', url)

  const response = await fetch(url)
  handleAuthError(response)

  if (!response.ok) {
    throw new Error(`Failed to fetch signals: ${response.statusText}`)
  }

  const data = await response.json()

  // Transform image URLs
  if (data.docs) {
    data.docs = data.docs.map((signal: any) => ({
      ...signal,
      images: signal.images?.map((img: any) => ({
        ...img,
        url: getMediaUrl(img),
      })),
    }))
  }

  return data
}

/**
 * Fetch a single signal by ID
 */
export async function fetchSignalById(id: string): Promise<Signal> {
  const response = await fetch(`${getApiUrl()}/api/signals/${id}?depth=1`)
  handleAuthError(response)

  if (!response.ok) {
    throw new Error(`Failed to fetch signal: ${response.statusText}`)
  }

  const signal = await response.json()

  // Transform image URLs
  if (signal.images) {
    signal.images = signal.images.map((img: any) => ({
      ...img,
      url: getMediaUrl(img),
    }))
  }

  return signal
}

/**
 * Create a new signal with optional photos
 */

/**
 * Serialize a signal's location from {latitude, longitude} object to
 * the [longitude, latitude] array format expected by Payload CMS point fields.
 */
function serializeSignalLocation(data: CreateSignalInput): Record<string, unknown> {
  const {location, ...rest} = data
  return {
    ...rest,
    ...(location ? {location: [location.longitude, location.latitude]} : {}),
  }
}

/** An error response from the API, with its HTTP status (e.g. 429 for the daily signal limit). */
export class ApiError extends Error {
  status: number

  constructor(message: string, status: number) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

export async function createSignal(
  signalData: CreateSignalInput,
  photos?: {uri: string; type: string; name: string}[],
  reporterUniqueId?: string,
  authToken?: string,
  onUploadProgress?: (current: number, total: number) => void
): Promise<Signal> {
  let response: Response

  const authHeaders: Record<string, string> = authToken
    ? {
        Authorization: `JWT ${authToken}`,
      }
    : {}

  if (photos && photos.length > 0) {
    // Upload photos first, then create signal with image references
    const imageIds: string[] = []

    for (let i = 0; i < photos.length; i++) {
      const photo = photos[i]

      // Call progress callback
      if (onUploadProgress) {
        onUploadProgress(i + 1, photos.length)
      }

      const formData = new FormData()
      formData.append('file', {
        uri: photo.uri,
        type: photo.type,
        name: photo.name,
      } as any)

      formData.append(
        '_payload',
        JSON.stringify({
          reporterUniqueId: reporterUniqueId || null,
        })
      )

      const uploadResponse = await fetch(`${getApiUrl()}/api/media`, {
        method: 'POST',
        headers: authHeaders,
        body: formData,
      })

      if (uploadResponse.ok) {
        const uploadedImage = await uploadResponse.json()
        imageIds.push(uploadedImage.doc.id)
      } else {
        const errorData = await uploadResponse.json().catch(() => ({}))
        const errorMessage = errorData.message || `Failed to upload photo: ${photo.name}`
        console.error('Photo upload failed:', errorMessage)
        throw new Error(errorMessage)
      }
    }

    // Create signal with uploaded image IDs
    response = await fetch(`${getApiUrl()}/api/signals`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...authHeaders,
      },
      body: JSON.stringify({
        ...serializeSignalLocation(signalData),
        images: imageIds,
      }),
    })
  } else {
    // Create signal without photos
    response = await fetch(`${getApiUrl()}/api/signals`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...authHeaders,
      },
      body: JSON.stringify(serializeSignalLocation(signalData)),
    })
  }

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}))
    console.log('[createSignal] Error response:', JSON.stringify(errorData, null, 2))
    // Payload CMS error structure can be: { message, errors } or { data: [{ message }] }
    const errorMessage =
      errorData.message ||
      errorData.errors?.[0]?.message ||
      errorData.data?.[0]?.message ||
      `Failed to create signal: ${response.statusText}`
    throw new ApiError(errorMessage, response.status)
  }

  return response.json()
}

/**
 * Check if reporter already has an active signal for the same container
 */
export async function checkExistingSignal(
  reporterUniqueId: string,
  containerReferenceId: string
): Promise<{exists: boolean; signal?: Signal}> {
  try {
    const response = await fetchSignals({
      reporterUniqueId,
      containerReferenceId,
      category: 'waste-container',
      limit: 1,
    })

    // Check if there are any non-resolved signals
    const activeSignal = response.docs.find(
      (signal) => signal.status !== 'resolved' && signal.status !== 'rejected'
    )

    return {
      exists: !!activeSignal,
      signal: activeSignal,
    }
  } catch (error) {
    console.error('Error checking existing signal:', error)
    return {exists: false}
  }
}

/**
 * Fetch signal statistics for a reporter
 */
export async function fetchSignalStats(
  reporterUniqueId: string
): Promise<{total: number; active: number}> {
  try {
    // Fetch all signals for this reporter
    const response = await fetchSignals({
      reporterUniqueId,
      limit: 1000, // High limit to get all signals
    })

    const total = response.totalDocs

    // Count active signals (not resolved or rejected)
    const active = response.docs.filter(
      (signal) => signal.status !== 'resolved' && signal.status !== 'rejected'
    ).length

    return {total, active}
  } catch (error) {
    console.error('Error fetching signal stats:', error)
    return {total: 0, active: 0}
  }
}

/**
 * Update an existing signal
 */
export async function updateSignal(
  id: string,
  signalData: Partial<Signal> & {
    newPhotos?: {uri: string; type: string; name: string}[]
    existingPhotoIds?: number[]
  },
  authToken?: string
): Promise<Signal> {
  const {newPhotos, existingPhotoIds, ...updateData} = signalData

  // Upload new photos if provided
  let allImageIds: number[] = existingPhotoIds || []

  if (newPhotos && newPhotos.length > 0) {
    for (const photo of newPhotos) {
      const formData = new FormData()
      formData.append('file', {
        uri: photo.uri,
        type: photo.type,
        name: photo.name,
      } as any)

      const uploadResponse = await fetch(`${getApiUrl()}/api/media`, {
        method: 'POST',
        headers: authToken ? {Authorization: `JWT ${authToken}`} : {},
        body: formData,
      })

      if (uploadResponse.ok) {
        const uploadedImage = await uploadResponse.json()
        allImageIds.push(uploadedImage.doc.id)
      } else {
        const errorData = await uploadResponse.json().catch(() => ({}))
        const errorMessage = errorData.message || `Failed to upload photo: ${photo.name}`
        console.error('Photo upload failed:', errorMessage)
        throw new Error(errorMessage)
      }
    }
  }

  // Update signal with all image IDs (existing + new)
  // Always include images field if existingPhotoIds was provided, even if empty array
  const finalUpdateData = {
    ...updateData,
    ...(updateData.location
      ? {location: [updateData.location.longitude, updateData.location.latitude]}
      : {}),
    ...(existingPhotoIds !== undefined ? {images: allImageIds} : {}),
  }

  const response = await fetch(`${getApiUrl()}/api/signals/${id}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      ...(authToken ? {Authorization: `JWT ${authToken}`} : {}),
    },
    body: JSON.stringify(finalUpdateData),
  })
  handleAuthError(response)

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}))
    throw new Error(errorData.message || `Failed to update signal: ${response.statusText}`)
  }

  return response.json()
}

/**
 * Create a new waste container
 */
export async function createWasteContainer(
  containerData: CreateContainerInput,
  authToken: string,
  photo?: {uri: string; type: string; name: string}
): Promise<WasteContainer> {
  let imageId: string | undefined

  // Upload photo if provided
  if (photo) {
    const formData = new FormData()
    formData.append('file', {
      uri: photo.uri,
      type: photo.type,
      name: photo.name,
    } as any)

    const uploadResponse = await fetch(`${getApiUrl()}/api/media`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${authToken}`,
      },
      body: formData,
    })

    if (!uploadResponse.ok) {
      throw new Error('Failed to upload container photo')
    }

    const uploadData = await uploadResponse.json()
    imageId = uploadData.doc.id
  }

  // Create container
  const response = await fetch(`${getApiUrl()}/api/waste-containers`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${authToken}`,
    },
    body: JSON.stringify({
      ...containerData,
      image: imageId,
      status: 'active',
    }),
  })

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}))
    handleAuthError(response)
    throw new Error(errorData.message || `Failed to create waste container: ${response.statusText}`)
  }

  return response.json()
}

/**
 * Update an existing waste container
 */
export async function updateWasteContainer(
  id: string,
  containerData: CreateContainerInput,
  authToken: string,
  photo?: {uri: string; type: string; name: string}
): Promise<WasteContainer> {
  let imageId: string | undefined

  // Upload photo if provided
  if (photo) {
    const formData = new FormData()
    formData.append('file', {
      uri: photo.uri,
      type: photo.type,
      name: photo.name,
    } as any)

    const uploadResponse = await fetch(`${getApiUrl()}/api/media`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${authToken}`,
      },
      body: formData,
    })

    if (!uploadResponse.ok) {
      throw new Error('Failed to upload container photo')
    }

    const uploadData = await uploadResponse.json()
    imageId = uploadData.doc.id
  }

  // Update container
  const updatePayload = {
    ...containerData,
    ...(imageId && {image: imageId}),
  }

  const response = await fetch(`${getApiUrl()}/api/waste-containers/${id}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${authToken}`,
    },
    body: JSON.stringify(updatePayload),
  })

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}))
    handleAuthError(response)
    throw new Error(errorData.message || `Failed to update waste container: ${response.statusText}`)
  }

  return response.json()
}

/**
 * Fetch assignments from Payload CMS
 */
export async function fetchAssignments(options?: {
  status?: 'pending' | 'in-progress' | 'completed' | 'cancelled'
  assignedTo?: number
  limit?: number
  page?: number
}): Promise<PayloadResponse<Assignment>> {
  const params = new URLSearchParams()

  if (options?.status) {
    params.append('where[status][equals]', options.status)
  }

  if (options?.assignedTo) {
    params.append('where[assignedTo][equals]', options.assignedTo.toString())
  }

  if (options?.limit) {
    params.append('limit', options.limit.toString())
  }

  if (options?.page) {
    params.append('page', options.page.toString())
  }

  // Always populate relationships
  params.append('depth', '2')
  params.append('sort', '-createdAt')

  const response = await fetch(`${getApiUrl()}/api/assignments?${params.toString()}`)
  handleAuthError(response)

  if (!response.ok) {
    throw new Error(`Failed to fetch assignments: ${response.statusText}`)
  }

  return response.json()
}

/**
 * Fetch a single assignment by ID
 */
export async function fetchAssignmentById(id: string): Promise<Assignment> {
  const response = await fetch(`${getApiUrl()}/api/assignments/${id}?depth=2`)
  handleAuthError(response)

  if (!response.ok) {
    throw new Error(`Failed to fetch assignment: ${response.statusText}`)
  }

  const data = await response.json()
  return data
}

/**
 * Create a new assignment
 */
export async function createAssignment(
  assignmentData: CreateAssignmentInput,
  authToken: string
): Promise<Assignment> {
  const response = await fetch(`${getApiUrl()}/api/assignments`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `JWT ${authToken}`,
    },
    body: JSON.stringify(assignmentData),
  })

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}))
    handleAuthError(response)
    throw new Error(errorData.message || `Failed to create assignment: ${response.statusText}`)
  }

  return response.json()
}

/**
 * Update an existing assignment
 */
export async function updateAssignment(
  id: string,
  assignmentData: Partial<Assignment>,
  authToken: string
): Promise<Assignment> {
  const response = await fetch(`${getApiUrl()}/api/assignments/${id}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `JWT ${authToken}`,
    },
    body: JSON.stringify(assignmentData),
  })

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}))
    handleAuthError(response)
    throw new Error(errorData.message || `Failed to update assignment: ${response.statusText}`)
  }

  return response.json()
}

/**
 * Calculate assignment progress based on container states
 */
export function calculateAssignmentProgress(assignment: Assignment): AssignmentProgress {
  const containers = Array.isArray(assignment.containers) ? assignment.containers : []
  const totalContainers = containers.length

  const containerStatuses = containers
    .filter((c): c is WasteContainer => typeof c === 'object' && 'id' in c)
    .map((container) => {
      const currentStates = container.state || []
      const requiredActivities = assignment.activities || []

      const completedActivities = requiredActivities.filter((activity) =>
        currentStates.includes(activity)
      )
      const pendingActivities = requiredActivities.filter(
        (activity) => !currentStates.includes(activity)
      )

      const isComplete = pendingActivities.length === 0 && requiredActivities.length > 0

      return {
        containerId: container.id,
        publicNumber: container.publicNumber,
        isComplete,
        completedActivities,
        pendingActivities,
      }
    })

  const completedContainers = containerStatuses.filter((c) => c.isComplete).length
  const percentageComplete =
    totalContainers > 0 ? Math.round((completedContainers / totalContainers) * 100) : 0

  return {
    assignmentId: assignment.id,
    totalContainers,
    completedContainers,
    percentageComplete,
    containerStatuses,
  }
}

// ─── Collection Metrics ───────────────────────────────────────────────────────

export interface DistrictStat {
  districtId: number
  districtName: string
  totalContainers: number
  collectedContainers: number
}

export interface ZoneStat {
  zoneNumber: number
  zoneName: string
  serviceCompanyId: number | null
  totalContainers: number
  collectedContainers: number
}

export interface TimeBucket {
  bucket: string
  bucketOrder: number
  containerCount: number
}

export interface DailyCollectionTrend {
  date: string
  totalContainers: number
  collectedContainers: number
}

export interface CollectionMetrics {
  from: string
  to: string
  byDistrict: DistrictStat[]
  byZone: ZoneStat[]
  byDay: DailyCollectionTrend[]
  byTimeSinceCollection: TimeBucket[]
  scheduleCompliance: {
    scheduledToday: number
    delayed: number
    missed: number
  }
}

export async function fetchCollectionMetrics(from: string, to: string): Promise<CollectionMetrics> {
  const params = new URLSearchParams({from, to})
  const url = `${getApiUrl()}/api/waste-containers/collection-metrics?${params.toString()}`
  console.log('[fetchCollectionMetrics] GET', url)
  const response = await fetch(url)
  if (!response.ok) {
    throw new Error(`Failed to fetch collection metrics: ${response.statusText}`)
  }
  const json = await response.json()
  return json
}

// ─── Subscriptions ────────────────────────────────────────────────────────────

/**
 * Fetch all city districts ordered by districtId.
 */
export async function fetchCityDistricts(): Promise<CityDistrict[]> {
  const url = `${getApiUrl()}/api/city-districts?limit=24&sort=districtId`
  const response = await fetch(url)
  if (!response.ok) {
    throw new Error(`Failed to fetch city districts: ${response.statusText}`)
  }
  const data = await response.json()
  return data.docs as CityDistrict[]
}

/**
 * Fetch the subscription for a given Expo push token string.
 * Returns null if no subscription exists yet.
 */
export async function fetchMySubscription(token: string): Promise<Subscription | null> {
  const url = `${getApiUrl()}/api/subscriptions/mine?token=${encodeURIComponent(token)}`
  const response = await fetch(url)
  if (!response.ok) {
    throw new Error(`Failed to fetch subscription: ${response.statusText}`)
  }
  const data = await response.json()
  return data.subscription as Subscription | null
}

/**
 * Create a new subscription document.
 */
export async function createSubscription(input: CreateSubscriptionInput): Promise<Subscription> {
  const url = `${getApiUrl()}/api/subscriptions`
  const response = await fetch(url, {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify(input),
  })
  if (!response.ok) {
    throw new Error(`Failed to create subscription: ${response.statusText}`)
  }
  const data = await response.json()
  return data.doc as Subscription
}

/**
 * Patch an existing subscription document.
 * Pass authToken when the user is authenticated to keep the user field linked.
 */
export async function updateSubscription(
  id: number | string,
  input: UpdateSubscriptionInput,
  authToken?: string | null,
  pushToken?: string | null
): Promise<Subscription> {
  // When a push token is present, always use /mine — it validates device ownership,
  // resolves category slugs to IDs, and handles upsert. This is correct even for
  // authenticated users because the JWT path sends raw slugs which Payload ignores.
  if (pushToken) {
    const url = `${getApiUrl()}/api/subscriptions/mine?token=${encodeURIComponent(pushToken)}`
    const response = await fetch(url, {
      method: 'PATCH',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify(input),
    })
    if (!response.ok) {
      const errorBody = await response.json().catch(() => ({}))
      const serverMessage = (errorBody as {error?: string}).error
      const detail = serverMessage ?? response.statusText
      console.error('[updateSubscription] PATCH /mine failed', {
        status: response.status,
        error: detail,
      })
      throw new Error(`Failed to update subscription: ${detail}`)
    }
    const data = await response.json()
    return data.doc as Subscription
  }

  // Fallback: authenticated users without a push token (e.g. linkUser) use JWT.
  if (authToken) {
    const url = `${getApiUrl()}/api/subscriptions/${id}`
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Authorization: `JWT ${authToken}`,
    }
    const response = await fetch(url, {method: 'PATCH', headers, body: JSON.stringify(input)})
    handleAuthError(response)
    if (!response.ok) {
      const errorBody = await response.json().catch(() => ({}))
      const eb = errorBody as {error?: string; message?: string}
      const serverMessage = eb.message ?? eb.error ?? response.statusText
      console.error('[updateSubscription] PATCH /:id failed', {
        status: response.status,
        error: serverMessage,
      })
      throw new Error(`Failed to update subscription: ${serverMessage}`)
    }
    const data = await response.json()
    return data.doc as Subscription
  }

  throw new Error('Cannot update subscription: no auth token and no push token')
}

/**
 * Resolve the Payload document id for a given Expo push token string.
 * Throws if the token is not yet registered on the server.
 */
export async function fetchPushTokenId(token: string): Promise<number | string> {
  const url = `${getApiUrl()}/api/push-tokens?where[token][equals]=${encodeURIComponent(token)}&limit=1`
  const response = await fetch(url)
  if (!response.ok) throw new Error('Could not resolve push token document')
  const data = await response.json()
  if (!data.docs?.length) throw new Error('Push token not registered on server')
  return data.docs[0].id
}

/**
 * Fetches mission profile summary for the authenticated user.
 */
export async function fetchMissionProfileMe(authToken: string): Promise<MissionProfileSummary> {
  const response = await fetch(`${getApiUrl()}/api/mission-profiles/me`, {
    headers: {
      Authorization: `JWT ${authToken}`,
    },
  })
  handleAuthError(response)

  if (!response.ok) {
    throw new Error(`Failed to fetch mission profile: ${response.statusText}`)
  }

  const data = (await response.json()) as Partial<MissionProfileSummary>
  return {
    darPoints: typeof data.darPoints === 'number' ? data.darPoints : 0,
    contributorLevel:
      data.contributorLevel === 'contributor' || data.contributorLevel === 'guardian'
        ? data.contributorLevel
        : 'beginner',
  }
}

/**
 * Missions ("Мисии") — gamified quest board
 */

function transformMissionMedia(mission: any): Mission {
  return {
    ...mission,
    tasks: (mission.tasks ?? []).map((task: any) => ({
      ...task,
      beforePhoto: task.beforePhoto
        ? {...task.beforePhoto, url: getMediaUrl(task.beforePhoto)}
        : task.beforePhoto,
      afterPhoto: task.afterPhoto
        ? {...task.afterPhoto, url: getMediaUrl(task.afterPhoto)}
        : task.afterPhoto,
    })),
    missionBeforePhotos: (mission.missionBeforePhotos ?? []).map((m: any) => ({
      ...m,
      url: getMediaUrl(m),
    })),
    missionAfterPhotos: (mission.missionAfterPhotos ?? []).map((m: any) => ({
      ...m,
      url: getMediaUrl(m),
    })),
  }
}

/**
 * POST /api/missions
 * Admin-only mission creation endpoint using collection create access.
 */
export async function createMission(
  input: CreateMissionInput,
  authToken: string
): Promise<Mission> {
  const response = await fetch(`${getApiUrl()}/api/missions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `JWT ${authToken}`,
    },
    body: JSON.stringify(input),
  })
  handleAuthError(response)

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}))
    const message =
      errorData?.message ||
      errorData?.errors?.[0]?.message ||
      errorData?.error ||
      `Failed to create mission: ${response.statusText}`
    throw new Error(message)
  }

  const created = await response.json()
  return transformMissionMedia(created)
}

/**
 * GET /api/missions/feed — quest board: open missions + the citizen's own
 * missions, each annotated server-side with `locked`/`unlockRequirement`.
 */
export async function fetchMissionsFeed(authToken: string): Promise<MissionsFeedResponse> {
  const response = await fetch(`${getApiUrl()}/api/missions/feed`, {
    headers: {Authorization: `JWT ${authToken}`},
  })
  handleAuthError(response)

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}))
    throw new Error(errorData.error || `Failed to load missions feed: ${response.statusText}`)
  }

  const data = await response.json()
  return {
    ...data,
    missions: (data.missions ?? []).map(transformMissionMedia),
  }
}

/**
 * Fetch a single mission by id (depth=1 to populate task/media relationships).
 */
export async function fetchMissionById(id: string, authToken?: string): Promise<Mission> {
  const params = new URLSearchParams({depth: '2'})

  params.set('select[id]', 'true')
  params.set('select[title]', 'true')
  params.set('select[status]', 'true')
  params.set('select[description]', 'true')
  params.set('select[level]', 'true')
  params.set('select[pointsReward]', 'true')
  params.set('select[generalInstructions]', 'true')
  params.set('select[tasks]', 'true')
  params.set('select[signal][id]', 'true')
  params.set('select[signal][title]', 'true')
  params.set('select[signal][location]', 'true')
  params.set('select[signal][cityObject][type]', 'true')
  params.set('select[signal][cityObject][referenceId]', 'true')
  params.set('select[inspector][id]', 'true')
  params.set('select[inspector][name]', 'true')
  params.set('select[inspector][email]', 'true')

  const response = await fetch(`${getApiUrl()}/api/missions/${id}?${params.toString()}`, {
    headers: authToken ? {Authorization: `JWT ${authToken}`} : {},
  })
  handleAuthError(response)

  if (!response.ok) {
    throw new Error(`Failed to fetch mission: ${response.statusText}`)
  }

  const mission = await response.json()
  return transformMissionMedia(mission)
}

/**
 * POST /api/missions/:id/claim
 */
export async function claimMission(id: string, authToken: string): Promise<Mission> {
  const response = await fetch(`${getApiUrl()}/api/missions/${id}/claim`, {
    method: 'POST',
    headers: {Authorization: `JWT ${authToken}`},
  })
  handleAuthError(response)

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}))
    throw new Error(errorData.error || `Failed to claim mission: ${response.statusText}`)
  }

  const data = await response.json()
  return transformMissionMedia(data.mission)
}

/**
 * Uploads a single photo to /api/media and returns the created media id.
 * Mirrors the upload-then-reference pattern used by `createSignal`.
 */
async function uploadMissionPhoto(
  photo: {uri: string; type: string; name: string},
  authToken: string
): Promise<number> {
  const formData = new FormData()
  formData.append('file', {
    uri: photo.uri,
    type: photo.type,
    name: photo.name,
  } as any)

  const response = await fetch(`${getApiUrl()}/api/media`, {
    method: 'POST',
    headers: {Authorization: `JWT ${authToken}`},
    body: formData,
  })

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}))
    throw new Error(errorData.message || `Failed to upload photo: ${photo.name}`)
  }

  const uploaded = await response.json()
  return uploaded.doc.id
}

/**
 * POST /api/missions/:id/submit-task
 * Uploads before/after photos (if provided) then submits the task progress.
 */
export async function submitMissionTask(
  missionId: string,
  taskId: string,
  photos: {
    before?: {uri: string; type: string; name: string}
    after?: {uri: string; type: string; name: string}
  },
  authToken: string
): Promise<Mission> {
  const [beforePhotoId, afterPhotoId] = await Promise.all([
    photos.before ? uploadMissionPhoto(photos.before, authToken) : Promise.resolve(undefined),
    photos.after ? uploadMissionPhoto(photos.after, authToken) : Promise.resolve(undefined),
  ])

  const response = await fetch(`${getApiUrl()}/api/missions/${missionId}/submit-task`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `JWT ${authToken}`,
    },
    body: JSON.stringify({taskId, beforePhotoId, afterPhotoId}),
  })
  handleAuthError(response)

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}))
    throw new Error(errorData.error || `Failed to submit task: ${response.statusText}`)
  }

  const data = await response.json()
  return transformMissionMedia(data.mission)
}

/**
 * Uploads mission-level before/after photos (hasMany) and attaches them to
 * the mission via `POST /:id/photos` (citizens have no generic PATCH access
 * on missions, so this dedicated endpoint is required).
 */
export async function submitMissionOverallPhotos(
  missionId: string,
  photos: {
    before?: {uri: string; type: string; name: string}[]
    after?: {uri: string; type: string; name: string}[]
  },
  authToken: string
): Promise<Mission> {
  const beforePhotoIds = photos.before
    ? await Promise.all(photos.before.map((p) => uploadMissionPhoto(p, authToken)))
    : []
  const afterPhotoIds = photos.after
    ? await Promise.all(photos.after.map((p) => uploadMissionPhoto(p, authToken)))
    : []

  const response = await fetch(`${getApiUrl()}/api/missions/${missionId}/photos`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `JWT ${authToken}`,
    },
    body: JSON.stringify({beforePhotoIds, afterPhotoIds}),
  })
  handleAuthError(response)

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}))
    throw new Error(errorData.error || `Failed to submit mission photos: ${response.statusText}`)
  }

  const data = await response.json()
  return transformMissionMedia(data.mission)
}
export async function submitMissionForReview(id: string, authToken: string): Promise<Mission> {
  const response = await fetch(`${getApiUrl()}/api/missions/${id}/submit-for-review`, {
    method: 'POST',
    headers: {Authorization: `JWT ${authToken}`},
  })
  handleAuthError(response)

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}))
    throw new Error(
      errorData.error || `Failed to submit mission for review: ${response.statusText}`
    )
  }

  const data = await response.json()
  return transformMissionMedia(data.mission)
}

/**
 * Fetches other citizens' `ready_for_review` missions available for
 * community verification (excludes the requester's own missions).
 */
export async function fetchVerifiableMissions(authToken: string): Promise<Mission[]> {
  const params = new URLSearchParams({
    'where[status][equals]': 'ready_for_review',
    depth: '1',
    limit: '50',
  })

  const response = await fetch(`${getApiUrl()}/api/missions?${params}`, {
    headers: {Authorization: `JWT ${authToken}`},
  })
  handleAuthError(response)

  if (!response.ok) {
    throw new Error(`Failed to load verifiable missions: ${response.statusText}`)
  }

  const data = await response.json()
  return (data.docs ?? []).map(transformMissionMedia)
}

/**
 * Submits a community verification (approve/reject) for another citizen's
 * `ready_for_review` mission. Purely advisory — never auto-completes the mission.
 */
export async function submitMissionVerification(
  missionId: string,
  decision: 'approve' | 'reject',
  comment: string | undefined,
  authToken: string
): Promise<void> {
  const response = await fetch(`${getApiUrl()}/api/mission-verifications`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `JWT ${authToken}`,
    },
    body: JSON.stringify({mission: missionId, decision, comment}),
  })
  handleAuthError(response)

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}))
    const message =
      errorData.errors?.[0]?.message ||
      errorData.message ||
      `Failed to submit verification: ${response.statusText}`
    throw new Error(message)
  }
}
