// ==============================
//  Reusable UI Primitives — GlassCard, PillButton, MetricBadge, StatusState
// ==============================
import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from 'react-native';
import { COLORS, RADIUS, SPACING } from '../theme/tokens';

export const HEADER_HEIGHT = 52;

export function ApexLogo({ style }: { style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[styles.apexLogo, style]}>
      <Text style={styles.apexLogoText}>APEX</Text>
    </View>
  );
}

export function AppHeader({
  title,
  right,
  onBack,
}: {
  title?: string;
  right?: React.ReactNode;
  onBack?: () => void;
}) {
  return (
    <View style={styles.appHeader}>
      <View style={styles.appHeaderLeft}>
        {onBack ? (
          <Pressable
            onPress={onBack}
            hitSlop={8}
            style={({ pressed }) => [styles.backBtn, pressed && styles.pressed]}
          >
            <Ionicons name="chevron-back" size={20} color={COLORS.text} />
          </Pressable>
        ) : null}
        <ApexLogo />
        {title ? (
          <Text style={styles.appHeaderTitle} numberOfLines={1}>
            {title}
          </Text>
        ) : null}
      </View>
      {right ? <View style={styles.appHeaderRight}>{right}</View> : null}
    </View>
  );
}

export function GlassCard({
  children,
  style,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return <View style={[styles.glass, style]}>{children}</View>;
}

export function PillButton({
  label,
  active = false,
  onPress,
  disabled = false,
  accentColor,
  style,
}: {
  label: string;
  active?: boolean;
  onPress?: () => void;
  disabled?: boolean;
  accentColor?: string;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.pill,
        active && {
          backgroundColor: accentColor || COLORS.accent,
          borderColor: accentColor || COLORS.accent,
        },
        disabled && styles.pillDisabled,
        pressed && !disabled && styles.pressed,
        style,
      ]}
    >
      <Text
        style={[
          styles.pillText,
          active && { color: COLORS.onAccent, fontWeight: '700' },
          disabled && { color: COLORS.text4 },
        ]}
        numberOfLines={1}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export function StatusState({
  loading = false,
  error = null,
  emptyText,
  onRetry,
}: {
  loading?: boolean;
  error?: string | null;
  emptyText?: string;
  onRetry?: () => void;
}) {
  if (loading) {
    return (
      <GlassCard style={styles.stateCard}>
        <ActivityIndicator color={COLORS.accent} size="large" />
        <Text style={styles.stateHint}>Syncing with Apex Pitwall…</Text>
      </GlassCard>
    );
  }
  if (error) {
    return (
      <GlassCard style={styles.stateCard}>
        <Ionicons name="cloud-offline-outline" size={28} color={COLORS.amber} />
        <Text style={styles.errorTitle}>Connection Issue</Text>
        <Text style={styles.stateText}>{error}</Text>
        <View style={styles.stateActions}>
          {onRetry && (
            <Pressable style={styles.primaryBtn} onPress={onRetry}>
              <Ionicons name="refresh" size={16} color={COLORS.onAccent} />
              <Text style={styles.primaryBtnText}>Retry</Text>
            </Pressable>
          )}
        </View>
      </GlassCard>
    );
  }
  if (emptyText) {
    return (
      <GlassCard style={styles.stateCard}>
        <Text style={styles.stateText}>{emptyText}</Text>
      </GlassCard>
    );
  }
  return null;
}

const styles = StyleSheet.create({
  apexLogo: {
    backgroundColor: COLORS.accent,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  apexLogoText: {
    color: COLORS.onAccent,
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  appHeader: {
    height: HEADER_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: SPACING.lg,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.line,
  },
  appHeaderLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minWidth: 0,
  },
  appHeaderTitle: {
    flexShrink: 1,
    color: COLORS.text,
    fontSize: 16,
    fontWeight: '800',
  },
  appHeaderRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 0,
  },
  backBtn: {
    marginLeft: -4,
    padding: 4,
    borderRadius: RADIUS.pill,
  },
  glass: {
    backgroundColor: COLORS.panel,
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
  },
  pill: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.fill,
    borderWidth: 1,
    borderColor: COLORS.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillDisabled: {
    opacity: 0.4,
  },
  pressed: {
    opacity: 0.78,
  },
  pillText: {
    color: COLORS.textSoft,
    fontSize: 12,
    fontWeight: '600',
  },
  stateCard: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 28,
    paddingHorizontal: 20,
    gap: 10,
  },
  stateHint: {
    color: COLORS.text3,
    fontSize: 13,
  },
  errorTitle: {
    color: COLORS.text,
    fontSize: 15,
    fontWeight: '700',
  },
  stateText: {
    color: COLORS.text2,
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 18,
  },
  stateActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 6,
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.accent,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: RADIUS.sm,
  },
  primaryBtnText: {
    color: COLORS.onAccent,
    fontWeight: '700',
    fontSize: 13,
  },
  ghostBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.fill,
    borderWidth: 1,
    borderColor: COLORS.lineStrong,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: RADIUS.sm,
  },
  ghostBtnText: {
    color: COLORS.text,
    fontWeight: '600',
    fontSize: 13,
  },
});
