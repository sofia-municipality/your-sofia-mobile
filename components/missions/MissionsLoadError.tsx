import {View, Text, StyleSheet, TouchableOpacity} from 'react-native'
import {useTranslation} from 'react-i18next'
import {missionColors, missionRadius, missionSpacing} from '@/styles/missionsTheme'
import {fonts, fontSizes} from '@/styles/tokens'

interface MissionsLoadErrorProps {
  message: string
  onRetry: () => void
}

/** Shown in place of a missions list that failed to load. */
export function MissionsLoadError({message, onRetry}: MissionsLoadErrorProps) {
  const {t} = useTranslation()

  return (
    <View style={styles.container}>
      <Text style={styles.title}>{t('missions.loadError')}</Text>
      <Text style={styles.message}>{message}</Text>
      <TouchableOpacity style={styles.retryButton} onPress={onRetry} accessibilityRole="button">
        <Text style={styles.retryText}>{t('common.retry')}</Text>
      </TouchableOpacity>
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: missionSpacing.lg,
    gap: missionSpacing.xs,
  },
  title: {
    fontFamily: fonts.bold,
    fontSize: fontSizes.body,
    color: missionColors.neonDanger,
    textAlign: 'center',
  },
  message: {
    fontFamily: fonts.regular,
    fontSize: fontSizes.bodySm,
    color: missionColors.textMuted,
    textAlign: 'center',
  },
  retryButton: {
    borderWidth: 1,
    borderColor: missionColors.neonPrimary,
    borderRadius: missionRadius.md,
    paddingHorizontal: missionSpacing.lg,
    paddingVertical: missionSpacing.xs,
    marginTop: missionSpacing.xs,
  },
  retryText: {
    fontFamily: fonts.semiBold,
    fontSize: fontSizes.bodySm,
    color: missionColors.neonPrimary,
  },
})
