// ==============================
//  Live Session Countdown Timer
// ==============================
import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { COLORS, RADIUS } from '../theme/tokens';

function splitRemaining(targetIso: string | undefined) {
  const targetMs = targetIso ? Date.parse(targetIso) : NaN;
  if (!Number.isFinite(targetMs)) {
    return { days: 0, hours: 0, mins: 0, secs: 0, done: true };
  }
  const diff = Math.max(0, Math.floor((targetMs - Date.now()) / 1000));
  const days = Math.floor(diff / 86400);
  const hours = Math.floor((diff % 86400) / 3600);
  const mins = Math.floor((diff % 3600) / 60);
  const secs = diff % 60;
  return { days, hours, mins, secs, done: diff === 0 };
}

export function Countdown({ target }: { target?: string }) {
  const [rem, setRem] = useState(() => splitRemaining(target));

  useEffect(() => {
    setRem(splitRemaining(target));
    const timer = setInterval(() => {
      setRem(splitRemaining(target));
    }, 1000);
    return () => clearInterval(timer);
  }, [target]);

  const boxes = [
    { val: rem.days, unit: 'DAYS' },
    { val: rem.hours, unit: 'HRS' },
    { val: rem.mins, unit: 'MIN' },
    { val: rem.secs, unit: 'SEC' },
  ];

  return (
    <View style={styles.row}>
      {boxes.map((b) => {
        const isSec = b.unit === 'SEC';
        return (
          <View key={b.unit} style={[styles.box, isSec && styles.boxSec]}>
            <Text style={[styles.val, isSec && styles.valSec]}>
              {String(b.val).padStart(2, '0')}
            </Text>
            <Text style={styles.unit}>{b.unit}</Text>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    gap: 8,
  },
  box: {
    flex: 1,
    maxWidth: 92,
    minWidth: 56,
    backgroundColor: 'rgba(7, 10, 15, 0.85)',
    borderWidth: 1,
    borderColor: COLORS.lineStrong,
    borderRadius: 11,
    paddingVertical: 10,
    paddingHorizontal: 8,
    alignItems: 'center',
  },
  boxSec: {
    borderColor: COLORS.accentLine,
  },
  val: {
    color: COLORS.text,
    fontSize: 24,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
    lineHeight: 26,
  },
  valSec: {
    color: COLORS.accent,
  },
  unit: {
    color: COLORS.text3,
    fontSize: 9.5,
    fontWeight: '700',
    letterSpacing: 1,
    marginTop: 3,
  },
});
