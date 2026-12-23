import React, {useState, useEffect, useCallback} from 'react'
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
} from 'react-native'
import {useTranslation} from 'react-i18next'
import {useFocusEffect, useRouter, useLocalSearchParams} from 'expo-router'
import {useBellAction} from '../../../contexts/BellActionContext'
import {fetchSignals} from '../../../lib/payload'
import {getUniqueReporterId} from '../../../lib/deviceId'
import {useNotifications} from '../../../hooks/useNotifications'
import {useRefreshOnFocus} from '../../../hooks/useRefreshOnFocus'
import {useLatestRequest} from '../../../hooks/useLatestRequest'
import {useAuth} from '@/contexts/AuthContext'
import type {Signal} from '../../../types/signal'
import {AlertCircle, Clock, CheckCircle, XCircle} from 'lucide-react-native'
import {colors, fonts, fontSizes} from '@/styles/tokens'

export default function SignalsScreen() {
  const {t, i18n} = useTranslation()
  const router = useRouter()
  const {containerReferenceId} = useLocalSearchParams<{containerReferenceId?: string}>()
  const {user, isAuthenticated} = useAuth()
  const {registerBellAction} = useBellAction()
  const {updatedSignalIds, removeUpdatedSignalId} = useNotifications()
  const [signals, setSignals] = useState<Signal[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [filter, setFilter] = useState<'all' | 'mine'>(() =>
    containerReferenceId ? 'all' : 'mine'
  )
  const [deviceId, setDeviceId] = useState<string | null>(null)

  useEffect(() => {
    getUniqueReporterId().then(setDeviceId)
  }, [])

  const handleCreateSignal = useCallback(() => {
    router.push('/(tabs)/signals/new' as any)
  }, [router])

  // Register the Plus button action when screen is focused
  useFocusEffect(
    useCallback(() => {
      registerBellAction(handleCreateSignal)
    }, [registerBellAction, handleCreateSignal])
  )

  const startRequest = useLatestRequest()

  const loadSignals = useCallback(
    async (isRefreshing = false) => {
      // The filter chips stay usable during pull-to-refresh: a slower response for the previous
      // filter must not replace the signals of the one now selected.
      const isLatest = startRequest()
      try {
        if (!isRefreshing) setLoading(true)
        setError(null)
        if (filter === 'mine' && !isAuthenticated) {
          setSignals([])
          return
        }
        const response = await fetchSignals({
          limit: 50,
          containerReferenceId: containerReferenceId,
          ...(filter === 'mine' ? {reporterUserId: user?.id} : {}),
        })
        if (isLatest()) setSignals(response.docs)
      } catch (err) {
        if (!isLatest()) return
        console.error('Error loading signals:', err)
        setError(err instanceof Error ? err.message : t('signals.error'))
      } finally {
        if (isLatest()) {
          setLoading(false)
          setRefreshing(false)
        }
      }
    },
    [t, containerReferenceId, filter, isAuthenticated, user, startRequest]
  )

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadSignals()
  }, [loadSignals])

  // Refresh signals when tab comes into focus
  useRefreshOnFocus(loadSignals)

  const onRefresh = () => {
    setRefreshing(true)
    loadSignals(true)
  }

  const getStatusIcon = (status: Signal['status']) => {
    const iconProps = {size: 18}
    switch (status) {
      case 'pending':
        return <Clock {...iconProps} color="#F59E0B" />
      case 'in-progress':
        return <AlertCircle {...iconProps} color={colors.primaryLight} />
      case 'resolved':
        return <CheckCircle {...iconProps} color={colors.success} />
      case 'rejected':
        return <XCircle {...iconProps} color={colors.error} />
      default:
        return null
    }
  }

  const getStatusColor = (status: Signal['status']) => {
    const colorMap = {
      pending: '#F59E0B',
      'in-progress': colors.primaryLight,
      resolved: colors.success,
      rejected: colors.error,
    }
    return colorMap[status] || colors.textSecondary
  }

  const renderSignalItem = ({item}: {item: Signal}) => {
    const hasUpdate = updatedSignalIds.includes(String(item.id))
    return (
      <TouchableOpacity
        style={styles.signalCard}
        onPress={() => {
          if (hasUpdate) removeUpdatedSignalId(String(item.id))
          router.push(`/(tabs)/signals/${item.id}` as any)
        }}
        accessibilityRole="button"
        accessibilityLabel={`${item.title}, ${t(`signals.status.${item.status}`)}${hasUpdate ? ', актуализиран' : ''}`}
        accessibilityHint="Отваря детайли на сигнала"
      >
        {hasUpdate && <View style={styles.updateDot} />}
        <View style={styles.signalHeader}>
          <View style={styles.statusBadge}>
            {getStatusIcon(item.status)}
            <Text style={[styles.statusText, {color: getStatusColor(item.status)}]}>
              {t(`signals.status.${item.status}`)}
            </Text>
          </View>
          <Text style={styles.categoryBadge}>{t(`signals.categories.${item.category}`)}</Text>
        </View>

        <Text style={styles.signalTitle}>{item.title}</Text>
        <Text style={styles.signalDescription} numberOfLines={2}>
          {item.description}
        </Text>

        {item.cityObject?.name && (
          <Text style={styles.signalObject}>📍 {item.cityObject.name}</Text>
        )}

        <Text style={styles.signalDate}>
          {new Date(item.createdAt).toLocaleDateString(i18n.language, {
            year: 'numeric',
            month: 'long',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
          })}
        </Text>
      </TouchableOpacity>
    )
  }

  if (loading && !refreshing) {
    return (
      <View style={styles.centerContainer}>
        <ActivityIndicator size="large" color={colors.primary} />
        <Text style={styles.loadingText}>{t('common.loading')}</Text>
      </View>
    )
  }

  if (error) {
    return (
      <View style={styles.centerContainer}>
        <Text style={styles.errorText} accessibilityLiveRegion="polite">
          {error}
        </Text>
        <TouchableOpacity
          style={styles.retryButton}
          onPress={() => loadSignals()}
          accessibilityRole="button"
          accessibilityLabel={t('common.retry')}
        >
          <Text style={styles.retryButtonText}>{t('common.retry')}</Text>
        </TouchableOpacity>
      </View>
    )
  }

  const renderListHeader = () => {
    return (
      <View>
        {!containerReferenceId && (
          <View style={styles.filterRow}>
            <TouchableOpacity
              style={[styles.filterChip, filter === 'all' && styles.filterChipActive]}
              onPress={() => setFilter('all')}
              accessibilityRole="button"
              accessibilityLabel={t('signals.allSignals')}
              accessibilityState={{selected: filter === 'all'}}
            >
              <Text
                style={[styles.filterChipText, filter === 'all' && styles.filterChipTextActive]}
              >
                {t('signals.allSignals')}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.filterChip, filter === 'mine' && styles.filterChipActive]}
              onPress={() => setFilter('mine')}
              accessibilityRole="button"
              accessibilityLabel={t('signals.mySignals')}
              accessibilityState={{selected: filter === 'mine'}}
            >
              <Text
                style={[styles.filterChipText, filter === 'mine' && styles.filterChipTextActive]}
              >
                {t('signals.mySignals')}
              </Text>
            </TouchableOpacity>
          </View>
        )}
        {containerReferenceId && (
          <View style={styles.filterBanner}>
            <Text style={styles.filterText}>
              {t('signals.filteredForContainer', {id: containerReferenceId})}
            </Text>
            <TouchableOpacity
              style={styles.filterClearButton}
              onPress={() => router.push('/(tabs)/signals' as any)}
            >
              <Text style={styles.filterClearButtonText}>{t('signals.clearFilter')}</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>
    )
  }

  return (
    <View style={styles.container}>
      <FlatList
        data={signals}
        renderItem={renderSignalItem}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContainer}
        ListHeaderComponent={renderListHeader}
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            <Text style={styles.emptyText}>{t('signals.noSignals')}</Text>
          </View>
        }
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.primary}
          />
        }
      />
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.surface2,
  },
  centerContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
    backgroundColor: colors.surface2,
  },
  loadingText: {
    marginTop: 12,
    fontSize: fontSizes.body,
    color: colors.textSecondary,
  },
  errorText: {
    fontSize: fontSizes.body,
    color: colors.error,
    textAlign: 'center',
    marginBottom: 16,
  },
  retryButton: {
    backgroundColor: colors.primary,
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 8,
  },
  retryButtonText: {
    color: colors.surface,
    fontSize: fontSizes.body,
    fontFamily: fonts.semiBold,
  },
  listContainer: {
    padding: 16,
  },
  signalCard: {
    backgroundColor: colors.surface,
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    shadowColor: '#000',
    shadowOffset: {width: 0, height: 1},
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2,
    overflow: 'visible',
  },
  updateDot: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: colors.error,
    borderWidth: 2,
    borderColor: colors.surface,
    zIndex: 1,
  },
  signalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  statusText: {
    fontSize: fontSizes.caption,
    fontFamily: fonts.semiBold,
    textTransform: 'uppercase',
  },
  categoryBadge: {
    fontSize: fontSizes.caption,
    color: colors.textSecondary,
    backgroundColor: colors.surface2,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  signalTitle: {
    fontSize: fontSizes.body,
    fontFamily: fonts.bold,
    color: colors.textPrimary,
    marginBottom: 8,
  },
  signalDescription: {
    fontSize: fontSizes.bodySm,
    color: colors.textSecondary,
    lineHeight: 20,
    marginBottom: 8,
  },
  signalObject: {
    fontSize: fontSizes.label,
    color: colors.primary,
    marginBottom: 8,
  },
  signalDate: {
    fontSize: fontSizes.caption,
    color: colors.textMuted,
  },
  emptyContainer: {
    padding: 40,
    alignItems: 'center',
  },
  emptyText: {
    fontSize: fontSizes.body,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  filterBanner: {
    backgroundColor: colors.primaryTint,
    padding: 12,
    borderRadius: 8,
    marginBottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  filterText: {
    fontSize: fontSizes.label,
    color: colors.primary,
    flex: 1,
  },
  filterClearButton: {
    marginLeft: 12,
    backgroundColor: colors.primary,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
  },
  filterClearButtonText: {
    color: '#fff',
    fontSize: fontSizes.caption,
    fontFamily: fonts.semiBold,
  },
  filterRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
  },
  filterChip: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
  },
  filterChipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  filterChipText: {
    fontSize: fontSizes.bodySm,
    fontFamily: fonts.semiBold,
    color: colors.textSecondary,
  },
  filterChipTextActive: {
    color: colors.surface,
  },
})
