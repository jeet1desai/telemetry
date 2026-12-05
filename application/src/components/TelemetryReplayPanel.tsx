// ==============================
//  TelemetryReplayPanel — Interactive Multi-Lap Race & Fastest Lap Telemetry Scrubber
// ==============================
import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import {
  LayoutChangeEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Svg, { Line, Path } from 'react-native-svg';
import { COLORS, COMPOUNDS, RADIUS, SPACING } from '../theme/tokens';
import type {
  TelemetryDriver,
  TelemetryRaceData,
  TelemetrySample,
  TelemetrySession,
} from '../types/apex';
import { formatLapTime, formatRaceClock } from '../utils/telemetry';
import { GlassCard } from './Primitives';

interface DriverFrame {
  driver: TelemetryDriver;
  sample: TelemetrySample;
  color: string;
}

interface TelemetryReplayPanelProps {
  telemetry: TelemetryRaceData;
  sessionMeta?: TelemetrySession | null;
  currentTime: number;
  playing: boolean;
  playbackRate: number;
  followCam: boolean;
  focusedDriverNumber: number | null;
  frames: DriverFrame[];
  onTogglePlay: () => void;
  onChangeRate: (rate: number) => void;
  onSeek: (timeSec: number) => void;
  onStepLap?: (delta: number) => void;
  onToggleFollow: () => void;
  onFocusDriver: (driverNumber: number) => void;
  onClose: () => void;
}

const RATES = [1, 2, 5, 15, 30];

function buildWavePath(driver: TelemetryDriver | undefined, maxDur: number, isRace: boolean): string {
  if (!driver) return '';
  const w = 320;
  const h = 44;
  if (isRace && driver.raceLaps && driver.raceLaps.length >= 2 && maxDur > 0) {
    const dts = driver.raceLaps.map((l) => l.dt).filter((dt) => Number.isFinite(dt) && dt > 0);
    if (!dts.length) return '';
    const minDt = Math.min(...dts) * 0.98;
    const maxDt = Math.min(Math.max(...dts), minDt * 1.35);
    const span = Math.max(maxDt - minDt, 2);
    return driver.raceLaps
      .map((l, i) => {
        const x = Math.min(1, Math.max(0, (l.t0 + l.dt * 0.5) / maxDur)) * w;
        const clamped = Math.max(minDt, Math.min(maxDt, l.dt));
        const norm = 1 - (clamped - minDt) / span;
        const y = 5 + (1 - norm) * (h - 10);
        return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  }
  const samples = driver.samples;
  if (!samples || samples.length < 2) return '';
  let maxSpd = 320;
  for (const s of samples) {
    if (s.speed > maxSpd) maxSpd = s.speed;
  }
  const span = Math.max(maxSpd - 40, 100);
  return samples
    .map((s, i) => {
      const x = s.p * w;
      const norm = Math.max(0, Math.min(1, (s.speed - 40) / span));
      const y = 5 + (1 - norm) * (h - 10);
      return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
}

function DriverCard({
  frame,
  tag,
  isRace,
}: {
  frame: DriverFrame | undefined;
  tag: string;
  isRace: boolean;
}) {
  if (!frame) return null;
  const { driver, sample, color } = frame;
  const drsOpen = (sample.drs || 0) >= 10;
  const comp = sample.compound ? COMPOUNDS[sample.compound] : null;
  const lapDur = sample.lapDuration || driver.lapDuration;

  return (
    <View style={[styles.driverBox, { borderLeftColor: color }]}>
      <View style={styles.driverHead}>
        <Text style={styles.driverTla}>{driver.acronym}</Text>
        <Text style={styles.driverTag}>{tag}</Text>
        {isRace && sample.lapNumber ? (
          <Text style={styles.lapBadge}>L{sample.lapNumber}</Text>
        ) : null}
        {comp && (
          <View style={[styles.tyreRing, { borderColor: comp.color }]}>
            <Text style={[styles.tyreLetter, { color: comp.color }]}>{comp.code}</Text>
          </View>
        )}
        <View style={[styles.drsBadge, drsOpen && styles.drsOpen]}>
          <Text style={[styles.drsText, drsOpen && styles.drsTextOpen]}>DRS</Text>
        </View>
      </View>

      <View style={styles.driverMetrics}>
        <Text style={styles.speedNum}>
          {sample.speed ?? 0} <Text style={styles.speedUnit}>km/h</Text>
        </Text>
        <Text style={styles.gearTag}>
          {sample.retired ? 'OUT' : sample.inPit ? 'PIT' : `G${sample.gear || 'N'}`}
        </Text>
        <Text style={styles.lapTime}>{formatLapTime(lapDur)}</Text>
      </View>

      <View style={styles.barsRow}>
        <View style={styles.barTrack}>
          <View
            style={[
              styles.barFill,
              {
                width: `${Math.min(100, Math.max(0, sample.throttle || 0))}%`,
                backgroundColor: COLORS.green,
              },
            ]}
          />
        </View>
        <View style={styles.barTrack}>
          <View
            style={[
              styles.barFill,
              {
                width: `${Math.min(100, Math.max(0, sample.brake || 0))}%`,
                backgroundColor: COLORS.red,
              },
            ]}
          />
        </View>
      </View>
    </View>
  );
}

export function TelemetryReplayPanel({
  telemetry,
  sessionMeta,
  currentTime,
  playing,
  playbackRate,
  followCam,
  focusedDriverNumber,
  frames,
  onTogglePlay,
  onChangeRate,
  onSeek,
  onStepLap,
  onToggleFollow,
  onFocusDriver,
  onClose,
}: TelemetryReplayPanelProps) {
  const [scrubWidth, setScrubWidth] = useState(300);

  const isRace =
    telemetry.mode === 'race' &&
    Array.isArray(telemetry.trackSamples) &&
    telemetry.trackSamples.length > 1;
  const maxDur = Math.max(telemetry.maxDuration || 1, 1);
  const ratio = Math.max(0, Math.min(1, currentTime / maxDur));

  const sortedFrames = useMemo(() => {
    return frames.slice().sort((a, b) => {
      if (isRace) {
        return (b.sample.totalProgress ?? 0) - (a.sample.totalProgress ?? 0);
      }
      return (a.driver.lapDuration || 999) - (b.driver.lapDuration || 999);
    });
  }, [frames, isRace]);

  const primaryFrame =
    sortedFrames.find((f) => f.driver.driverNumber === focusedDriverNumber) || sortedFrames[0];
  const secondaryFrame =
    sortedFrames.find((f) => f.driver.driverNumber !== primaryFrame?.driver.driverNumber) || null;

  const primaryWave = useMemo(
    () => buildWavePath(primaryFrame?.driver, maxDur, isRace),
    [primaryFrame?.driver, maxDur, isRace]
  );

  const handleScrubLayout = (e: LayoutChangeEvent) => {
    if (e.nativeEvent.layout.width > 0) {
      setScrubWidth(e.nativeEvent.layout.width);
    }
  };

  const seekFromX = (x: number) => {
    const pct = Math.max(0, Math.min(1, x / Math.max(scrubWidth, 1)));
    onSeek(pct * maxDur);
  };

  const leaderLap = sortedFrames[0]?.sample.lapNumber || 1;

  return (
    <GlassCard style={styles.dock}>
      {/* Header Controls */}
      <View style={styles.headRow}>
        <View style={styles.sessionInfo}>
          <View style={styles.lapChip}>
            <Text style={styles.lapChipText}>
              {isRace
                ? `LAP ${leaderLap}/${telemetry.totalLaps || '?'}`
                : `${sortedFrames.length} CARS`}
            </Text>
          </View>
          <Text style={styles.sessionTitle} numberOfLines={1}>
            {sessionMeta ? `${sessionMeta.year} · ${sessionMeta.sessionName}` : 'OpenF1 Replay'}
          </Text>
        </View>

        <View style={styles.ctrlRow}>
          {isRace && onStepLap && (
            <>
              <Pressable style={styles.miniBtn} onPress={() => onStepLap(-1)}>
                <Text style={styles.miniBtnText}>-1L</Text>
              </Pressable>
              <Pressable style={styles.miniBtn} onPress={() => onStepLap(1)}>
                <Text style={styles.miniBtnText}>+1L</Text>
              </Pressable>
            </>
          )}
          <Pressable style={styles.playBtn} onPress={onTogglePlay}>
            <Ionicons name={playing ? 'pause' : 'play'} size={14} color={COLORS.onAccent} />
            <Text style={styles.playBtnText}>{playing ? 'Pause' : 'Play'}</Text>
          </Pressable>
          <Pressable
            style={[styles.miniBtn, followCam && styles.miniBtnActive]}
            onPress={onToggleFollow}
          >
            <Text style={[styles.miniBtnText, followCam && styles.miniBtnTextActive]}>Follow</Text>
          </Pressable>
          <Pressable style={styles.closeBtn} onPress={onClose}>
            <Ionicons name="close" size={16} color={COLORS.textSoft} />
          </Pressable>
        </View>
      </View>

      {/* Driver Strip */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.stripContent}
      >
        {sortedFrames.map((f, idx) => {
          const active = f.driver.driverNumber === primaryFrame?.driver.driverNumber;
          return (
            <Pressable
              key={f.driver.driverNumber}
              onPress={() => onFocusDriver(f.driver.driverNumber)}
              style={[
                styles.driverChip,
                active && { borderColor: f.color, backgroundColor: `${f.color}24` },
              ]}
            >
              <View style={[styles.chipDot, { backgroundColor: f.color }]} />
              <Text style={styles.chipPos}>P{idx + 1}</Text>
              <Text style={[styles.chipTla, active && { color: COLORS.text }]}>
                {f.driver.acronym}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {/* Dual Telemetry Comparison */}
      <View style={styles.duelRow}>
        <DriverCard
          frame={primaryFrame}
          tag={`P${Math.max(1, sortedFrames.indexOf(primaryFrame!) + 1)}`}
          isRace={isRace}
        />
        {secondaryFrame && (
          <DriverCard
            frame={secondaryFrame}
            tag={`VS P${sortedFrames.indexOf(secondaryFrame) + 1}`}
            isRace={isRace}
          />
        )}
      </View>

      {/* Interactive Scrubber + Speed/Pace Waveform */}
      <Pressable
        onLayout={handleScrubLayout}
        onPress={(e) => seekFromX(e.nativeEvent.locationX)}
        style={styles.scrubberWrap}
      >
        <Svg width="100%" height={44} viewBox="0 0 320 44" preserveAspectRatio="none">
          {primaryWave ? (
            <Path
              d={primaryWave}
              fill="none"
              stroke={primaryFrame?.color || COLORS.accent}
              strokeWidth={1.8}
              strokeOpacity={0.9}
            />
          ) : null}
          <Line
            x1={(ratio * 320).toFixed(1)}
            y1={0}
            x2={(ratio * 320).toFixed(1)}
            y2={44}
            stroke={COLORS.accent}
            strokeWidth={2.2}
          />
        </Svg>
        <View style={styles.clockBar}>
          <Text style={styles.clockText}>
            {formatRaceClock(currentTime)} / {formatRaceClock(maxDur)}
          </Text>
          <View style={styles.ratesRow}>
            {RATES.map((r) => (
              <Pressable
                key={r}
                onPress={() => onChangeRate(r)}
                style={[styles.rateBtn, playbackRate === r && styles.rateBtnActive]}
              >
                <Text style={[styles.rateText, playbackRate === r && styles.rateTextActive]}>
                  {r}x
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
      </Pressable>
    </GlassCard>
  );
}

const styles = StyleSheet.create({
  dock: {
    gap: SPACING.sm,
    padding: SPACING.md,
  },
  headRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    flexWrap: 'wrap',
  },
  sessionInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  lapChip: {
    backgroundColor: COLORS.accent,
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 3,
  },
  lapChipText: {
    color: COLORS.onAccent,
    fontSize: 10,
    fontWeight: '800',
  },
  sessionTitle: {
    color: COLORS.text,
    fontSize: 12,
    fontWeight: '700',
    flexShrink: 1,
  },
  ctrlRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  miniBtn: {
    backgroundColor: COLORS.fill,
    borderWidth: 1,
    borderColor: COLORS.lineStrong,
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  miniBtnActive: {
    backgroundColor: COLORS.accentSoft,
    borderColor: COLORS.accent,
  },
  miniBtnText: {
    color: COLORS.textSoft,
    fontSize: 11,
    fontWeight: '700',
  },
  miniBtnTextActive: {
    color: COLORS.accent,
  },
  playBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.accent,
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  playBtnText: {
    color: COLORS.onAccent,
    fontSize: 11,
    fontWeight: '800',
  },
  closeBtn: {
    padding: 4,
  },
  stripContent: {
    gap: 6,
    paddingVertical: 2,
  },
  driverChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 7,
    backgroundColor: COLORS.fill,
    borderWidth: 1,
    borderColor: COLORS.line,
  },
  chipDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  chipPos: {
    color: COLORS.text3,
    fontSize: 10,
    fontWeight: '700',
  },
  chipTla: {
    color: COLORS.textSoft,
    fontSize: 11,
    fontWeight: '800',
  },
  duelRow: {
    flexDirection: 'row',
    gap: 8,
  },
  driverBox: {
    flex: 1,
    backgroundColor: 'rgba(255,255,255,0.03)',
    borderWidth: 1,
    borderColor: COLORS.line,
    borderLeftWidth: 3,
    borderRadius: RADIUS.sm,
    padding: 8,
    gap: 6,
  },
  driverHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexWrap: 'wrap',
  },
  driverTla: {
    color: COLORS.text,
    fontSize: 13,
    fontWeight: '800',
  },
  driverTag: {
    color: COLORS.text3,
    fontSize: 10,
    fontWeight: '700',
  },
  lapBadge: {
    color: COLORS.textSoft,
    fontSize: 10,
    fontWeight: '700',
    backgroundColor: COLORS.fill,
    paddingHorizontal: 4,
    paddingVertical: 1,
    borderRadius: 4,
  },
  tyreRing: {
    width: 17,
    height: 17,
    borderRadius: 9,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tyreLetter: {
    fontSize: 9,
    fontWeight: '800',
  },
  drsBadge: {
    marginLeft: 'auto',
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: COLORS.line,
  },
  drsOpen: {
    backgroundColor: COLORS.greenSoft,
    borderColor: COLORS.green,
  },
  drsText: {
    color: COLORS.text4,
    fontSize: 9,
    fontWeight: '800',
  },
  drsTextOpen: {
    color: COLORS.green,
  },
  driverMetrics: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
  },
  speedNum: {
    color: COLORS.text,
    fontSize: 16,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  speedUnit: {
    color: COLORS.text3,
    fontSize: 10,
    fontWeight: '500',
  },
  gearTag: {
    color: COLORS.accent,
    fontSize: 12,
    fontWeight: '800',
  },
  lapTime: {
    color: COLORS.text2,
    fontSize: 11,
    fontVariant: ['tabular-nums'],
  },
  barsRow: {
    flexDirection: 'row',
    gap: 4,
  },
  barTrack: {
    flex: 1,
    height: 4,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: 2,
    overflow: 'hidden',
  },
  barFill: {
    height: '100%',
  },
  scrubberWrap: {
    backgroundColor: '#06080c',
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: RADIUS.sm,
    overflow: 'hidden',
    paddingTop: 2,
  },
  clockBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderTopWidth: 1,
    borderTopColor: COLORS.line,
  },
  clockText: {
    color: COLORS.text2,
    fontSize: 11,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  ratesRow: {
    flexDirection: 'row',
    gap: 4,
  },
  rateBtn: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    backgroundColor: COLORS.fill,
  },
  rateBtnActive: {
    backgroundColor: COLORS.accent,
  },
  rateText: {
    color: COLORS.text3,
    fontSize: 10,
    fontWeight: '700',
  },
  rateTextActive: {
    color: COLORS.onAccent,
  },
});
