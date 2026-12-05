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
      {boxes.map((b) => (
        <View key={b.unit} style={styles.box}>
          <Text style={styles.val}>{String(b.val).padStart(2, '0')}</Text>
          <Text style={styles.unit}>{b.unit}</Text>
        </View>
      ))}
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
    minWidth: 56,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: RADIUS.sm,
    paddingVertical: 8,
    alignItems: 'center',
  },
  val: {
    color: COLORS.text,
    fontSize: 20,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  unit: {
    color: COLORS.text3,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.8,
    marginTop: 2,
  },
});
