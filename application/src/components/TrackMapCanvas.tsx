// ==============================
//  TrackMapCanvas — Interactive Native SVG Circuit + Live/Replay F1 Cars + Optional 3D WebView
// ==============================
import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  PanResponder,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Svg, { Circle, G, Line, Path, Rect, Text as SvgText } from 'react-native-svg';
import { WebView } from 'react-native-webview';
import { useConfig } from '../context/ConfigContext';
import { COLORS, RADIUS } from '../theme/tokens';
import type { Circuit, GeoJsonGeometry, TelemetrySample } from '../types/apex';
import { api } from '../utils/api';
import { createTrackProjector } from '../utils/geometry';

export interface RenderedCar {
  driverNumber: number | string;
  acronym: string;
  color: string;
  sample: TelemetrySample;
  rank?: number;
  inPit?: boolean;
  retired?: boolean;
  finished?: boolean;
}

interface TrackMapCanvasProps {
  circuit: Circuit | null;
  cars?: RenderedCar[];
  safetyCarSample?: TelemetrySample | null;
  focusedDriverNumber?: number | string | null;
  onSelectDriver?: (driverNumber: number | string) => void;
  followCam?: boolean;
  height?: number;
  flexFill?: boolean;
  liveMode?: boolean;
  loading?: boolean;
  fallbackSamples?: TelemetrySample[] | null;
  topRightExtra?: React.ReactNode;
}

function speedToColor(speed: number): string {
  if (speed >= 285) return '#ccff00';
  if (speed >= 220) return '#00ffa3';
  if (speed >= 140) return '#f2c94c';
  return '#ff4d4f';
}

export function TrackMapCanvas({
  circuit,
  cars = [],
  safetyCarSample = null,
  focusedDriverNumber = null,
  onSelectDriver,
  followCam = false,
  height = 290,
  flexFill = false,
  liveMode = false,
  loading = false,
  fallbackSamples = null,
  topRightExtra,
}: TrackMapCanvasProps) {
  const { serverOrigin, webOrigin } = useConfig();
  const [mode3d, setMode3d] = useState(false);
  const [webLoading, setWebLoading] = useState(true);
  const [webError, setWebError] = useState<string | null>(null);
  const [webRetryKey, setWebRetryKey] = useState(0);
  const [fetchedGeom, setFetchedGeom] = useState<{ id: string; geometry: GeoJsonGeometry } | null>(
    null
  );
  const [fetchingGeom, setFetchingGeom] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const webViewRef = useRef<any>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const panStartRef = useRef({ x: 0, y: 0 });
  const panRef = useRef(pan);
  panRef.current = pan;

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 4 || Math.abs(g.dy) > 4,
        onPanResponderGrant: () => {
          panStartRef.current = { ...panRef.current };
        },
        onPanResponderMove: (_, g) => {
          setPan({
            x: panStartRef.current.x + g.dx,
            y: panStartRef.current.y + g.dy,
          });
        },
      }),
    []
  );

  const vw = 360;
  const vh = 250;

  useEffect(() => {
    if (!circuit || circuit.geometry) {
      setFetchingGeom(false);
      return;
    }
    if (fetchedGeom?.id === circuit.id) return;
    let cancelled = false;
    setFetchingGeom(true);
    api
      .loadCircuitDetail(serverOrigin, circuit.id)
      .then((detail) => {
        if (!cancelled && detail?.geometry) {
          setFetchedGeom({ id: circuit.id, geometry: detail.geometry });
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setFetchingGeom(false);
      });
    return () => {
      cancelled = true;
    };
  }, [circuit, fetchedGeom?.id, serverOrigin]);

  const effectiveGeometry = useMemo<GeoJsonGeometry | null>(() => {
    if (circuit?.geometry) return circuit.geometry;
    if (circuit && fetchedGeom?.id === circuit.id) return fetchedGeom.geometry;
    if (fallbackSamples && fallbackSamples.length > 2) {
      const coords = fallbackSamples
        .filter((s) => Number.isFinite(s.lon) && Number.isFinite(s.lat))
        .map((s) => [s.lon, s.lat]);
      if (coords.length > 2) {
        return { type: 'LineString', coordinates: coords };
      }
    }
    return null;
  }, [circuit, fetchedGeom, fallbackSamples]);

  const extraCoords = useMemo(() => {
    const pts: Array<[number, number]> = [];
    for (const c of cars) {
      if (Number.isFinite(c.sample.lon) && Number.isFinite(c.sample.lat)) {
        pts.push([c.sample.lon, c.sample.lat]);
      }
    }
    return pts.length && !effectiveGeometry ? pts : undefined;
  }, [cars, effectiveGeometry]);

  const projector = useMemo(
    () => createTrackProjector(effectiveGeometry, vw, vh, 24, extraCoords),
    [effectiveGeometry, extraCoords]
  );

  const focusedCar = useMemo(
    () =>
      cars.find((c) => String(c.driverNumber) === String(focusedDriverNumber)) || cars[0] || null,
    [cars, focusedDriverNumber]
  );

  // Follow camera smoothly centers viewBox on focused driver when zoom > 1 or followCam active
  const activeZoom = followCam && cars.length > 0 ? Math.max(zoom, 2.3) : zoom;

  const viewBoxStr = useMemo(() => {
    if (!projector) return `0 0 ${vw} ${vh}`;
    let cx = vw / 2 - pan.x / activeZoom;
    let cy = vh / 2 - pan.y / activeZoom;

    if (followCam && focusedCar) {
      const p = projector.project(focusedCar.sample.lon, focusedCar.sample.lat);
      cx = p.x - pan.x / activeZoom;
      cy = p.y - pan.y / activeZoom;
    }

    const boxW = vw / activeZoom;
    const boxH = vh / activeZoom;
    return `${(cx - boxW / 2).toFixed(1)} ${(cy - boxH / 2).toFixed(1)} ${boxW.toFixed(1)} ${boxH.toFixed(1)}`;
  }, [projector, activeZoom, pan, followCam, focusedCar]);

  const web3dUrl = useMemo(() => {
    const params = new URLSearchParams({ embed: '1' });
    if (liveMode) {
      params.set('live', '1');
      if (followCam) params.set('follow', '1');
      if (focusedDriverNumber != null) params.set('focus', String(focusedDriverNumber));
    }
    if (!circuit) return `${webOrigin}?${params.toString()}`;
    return `${webOrigin}/circuit/${circuit.slug}?${params.toString()}`;
    // Exclude followCam/focusedDriverNumber so toggling camera/driver syncs via bridge without reload
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [webOrigin, circuit, liveMode]);

  useEffect(() => {
    if (mode3d) {
      setWebLoading(true);
      setWebError(null);
    }
  }, [web3dUrl, mode3d, webRetryKey]);

  // Push live Follow / Focused Driver changes into embedded 3D Globe without reloading WebView
  useEffect(() => {
    if (!mode3d || !liveMode || webLoading) return;
    const payload = {
      type: 'apex-embed-control',
      follow: Boolean(followCam),
      focus: focusedDriverNumber != null ? String(focusedDriverNumber) : null,
    };
    if (Platform.OS === 'web') {
      iframeRef.current?.contentWindow?.postMessage(payload, '*');
    } else {
      webViewRef.current?.injectJavaScript(
        `window.dispatchEvent(new CustomEvent('apex-embed-control', { detail: ${JSON.stringify(payload)} })); true;`
      );
    }
  }, [mode3d, liveMode, webLoading, followCam, focusedDriverNumber]);

  const invScale = 1 / Math.sqrt(activeZoom);

  return (
    <View style={[styles.container, flexFill ? styles.containerFill : { height }]}>
      {/* Top Overlay Toolbar */}
      <View style={styles.topOverlay}>
        <View style={styles.modePill}>
          <Pressable
            onPress={() => setMode3d(false)}
            style={[styles.modeBtn, !mode3d && styles.modeBtnActive]}
          >
            <Text style={[styles.modeBtnText, !mode3d && styles.modeBtnTextActive]}>
              {liveMode ? 'Live Track' : '2D Vector'}
            </Text>
          </Pressable>
          <Pressable
            onPress={() => {
              setWebLoading(true);
              setWebError(null);
              setMode3d(true);
            }}
            style={[styles.modeBtn, mode3d && styles.modeBtnActive]}
          >
            <Text style={[styles.modeBtnText, mode3d && styles.modeBtnTextActive]}>3D Globe</Text>
          </Pressable>
        </View>

        <View style={styles.rightControls}>
          {!mode3d && (
            <View style={styles.zoomControls}>
              <Pressable
                onPress={() => setZoom((z) => Math.min(6, Number((z * 1.35).toFixed(2))))}
                style={styles.iconBtn}
                hitSlop={6}
              >
                <Ionicons name="add" size={16} color={COLORS.text} />
              </Pressable>
              <Pressable
                onPress={() => setZoom((z) => Math.max(1, Number((z / 1.35).toFixed(2))))}
                style={styles.iconBtn}
                hitSlop={6}
              >
                <Ionicons name="remove" size={16} color={COLORS.text} />
              </Pressable>
              <Pressable
                onPress={() => {
                  setZoom(1);
                  setPan({ x: 0, y: 0 });
                }}
                style={styles.iconBtn}
                hitSlop={6}
              >
                <Ionicons name="scan-outline" size={14} color={COLORS.textSoft} />
              </Pressable>
            </View>
          )}
          {topRightExtra}
        </View>
      </View>

      {mode3d ? (
        <View style={styles.webWrap}>
          {webError ? (
            <View style={styles.webErrorBox}>
              <Ionicons name="globe-outline" size={26} color={COLORS.text3} />
              <Text style={styles.webErrorTitle}>3D Globe unavailable</Text>
              <Text style={styles.webErrorSub} numberOfLines={2}>
                {webError}
              </Text>
              <Pressable
                onPress={() => {
                  setWebError(null);
                  setWebLoading(true);
                  setWebRetryKey((k) => k + 1);
                }}
                style={styles.webRetryBtn}
              >
                <Text style={styles.webRetryText}>Retry</Text>
              </Pressable>
            </View>
          ) : Platform.OS === 'web' ? (
            React.createElement('iframe', {
              key: `${web3dUrl}-${webRetryKey}`,
              ref: (el: HTMLIFrameElement | null) => {
                iframeRef.current = el;
              },
              src: web3dUrl,
              title: circuit ? `${circuit.location} 3D Map` : 'F1 3D Globe',
              onLoad: () => setWebLoading(false),
              allow: 'fullscreen',
              style: {
                width: '100%',
                height: '100%',
                border: 'none',
                display: 'block',
                backgroundColor: '#07090d',
              },
            })
          ) : (
            <WebView
              key={`${web3dUrl}-${webRetryKey}`}
              ref={(el) => {
                webViewRef.current = el;
              }}
              source={{ uri: web3dUrl }}
              style={styles.webview}
              originWhitelist={['*']}
              mixedContentMode="always"
              onLoadEnd={() => setWebLoading(false)}
              onError={(e) => {
                setWebLoading(false);
                setWebError(e.nativeEvent?.description || 'Connection timed out');
              }}
              onHttpError={(e) => {
                setWebLoading(false);
                setWebError(`HTTP ${e.nativeEvent?.statusCode ?? 500}`);
              }}
              javaScriptEnabled
              domStorageEnabled
              allowsInlineMediaPlayback
            />
          )}
          {webLoading && !webError && (
            <View style={styles.webLoader}>
              <ActivityIndicator color={COLORS.accent} />
              <Text style={styles.webLoaderText}>Loading 3D MapLibre + Three.js Globe…</Text>
            </View>
          )}
        </View>
      ) : !projector ? (
        <View style={styles.emptyWrap}>
          {loading || fetchingGeom ? (
            <>
              <ActivityIndicator color={COLORS.accent} />
              <Text style={styles.emptyText}>Loading track geometry…</Text>
            </>
          ) : (
            <>
              <Ionicons name="map-outline" size={28} color={COLORS.text4} />
              <Text style={styles.emptyText}>No track geometry loaded</Text>
            </>
          )}
        </View>
      ) : (
        <View style={styles.svgWrap} {...panResponder.panHandlers}>
          <Svg width="100%" height="100%" viewBox={viewBoxStr}>
            {/* Subtle Telemetry Grid Backdrop */}
            <Rect x={-400} y={-400} width={1200} height={1050} fill="#080c12" />

            {/* Outer Track Shoulder / Kerb Glow */}
            {projector.paths.map((d, idx) => (
              <Path
                key={`outer-${idx}`}
                d={d}
                fill="none"
                stroke="#1c2432"
                strokeWidth={11 * invScale}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ))}

            {/* Dark Racing Asphalt */}
            {projector.paths.map((d, idx) => (
              <Path
                key={`asphalt-${idx}`}
                d={d}
                fill="none"
                stroke="#2b3342"
                strokeWidth={7 * invScale}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ))}

            {/* Apex Neon Racing Line */}
            {projector.paths.map((d, idx) => (
              <Path
                key={`line-${idx}`}
                d={d}
                fill="none"
                stroke={COLORS.accent}
                strokeOpacity={0.75}
                strokeWidth={1.6 * invScale}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ))}

            {/* Start / Finish Checkered Line */}
            {projector.startPoint && (
              <G
                transform={`translate(${projector.startPoint.x.toFixed(1)}, ${projector.startPoint.y.toFixed(1)}) rotate(${(projector.startPoint.angleDeg + 90).toFixed(1)})`}
              >
                <Line
                  x1={-7 * invScale}
                  y1={0}
                  x2={7 * invScale}
                  y2={0}
                  stroke="#ffffff"
                  strokeWidth={2.8 * invScale}
                  strokeDasharray={`${2.2 * invScale} ${2.2 * invScale}`}
                />
              </G>
            )}

            {/* Safety Car */}
            {safetyCarSample && (() => {
              const scPos = projector.project(safetyCarSample.lon, safetyCarSample.lat);
              const rot = (safetyCarSample.heading || 0) - 90;
              return (
                <G
                  transform={`translate(${scPos.x.toFixed(1)}, ${scPos.y.toFixed(1)}) scale(${invScale.toFixed(3)})`}
                >
                  <Circle r={10} fill="rgba(255,176,32,0.22)" />
                  <G transform={`rotate(${rot.toFixed(1)})`}>
                    <Rect x={-5} y={-2.5} width={10} height={5} rx={1.5} fill="#ffb020" stroke="#111" strokeWidth={0.8} />
                  </G>
                  <G transform="translate(0, -11)">
                    <Rect x={-11} y={-6} width={22} height={11} rx={3} fill="#ffb020" />
                    <SvgText
                      x={0}
                      y={2}
                      fill="#07090d"
                      fontSize={7.5}
                      fontWeight="800"
                      textAnchor="middle"
                    >
                      SC
                    </SvgText>
                  </G>
                </G>
              );
            })()}

            {/* Active F1 Cars (drawn bottom-to-focused so focused car renders on top) */}
            {cars
              .filter((c) => !c.retired)
              .slice()
              .sort((a, b) => {
                const aF = String(a.driverNumber) === String(focusedDriverNumber) ? 1 : 0;
                const bF = String(b.driverNumber) === String(focusedDriverNumber) ? 1 : 0;
                return aF - bF;
              })
              .map((car) => {
                const pt = projector.project(car.sample.lon, car.sample.lat);
                const isFocused = String(car.driverNumber) === String(focusedDriverNumber);
                const rot = (car.sample.heading || 0) - 90;
                const carScale = invScale * (isFocused ? 1.28 : 1);
                const labelOffset = isFocused ? -15 : -11;
                const spdColor = speedToColor(car.sample.speed || 0);

                return (
                  <G
                    key={String(car.driverNumber)}
                    transform={`translate(${pt.x.toFixed(1)}, ${pt.y.toFixed(1)}) scale(${carScale.toFixed(3)})`}
                    onPress={() => onSelectDriver?.(car.driverNumber)}
                  >
                    {/* Focus Halo */}
                    {isFocused && (
                      <Circle
                        r={12}
                        fill={`${car.color}33`}
                        stroke={spdColor}
                        strokeWidth={1.2}
                      />
                    )}

                    {/* Top-down F1 Car Silhouette */}
                    <G transform={`rotate(${rot.toFixed(1)})`}>
                      {/* Front Wing */}
                      <Rect x={4.5} y={-3.8} width={1.8} height={7.6} rx={0.6} fill={car.color} />
                      {/* Chassis Body */}
                      <Path
                        d="M-6,-2.4 L3,-1.8 L6.2,0 L3,1.8 L-6,2.4 Z"
                        fill={car.color}
                        stroke="#07090d"
                        strokeWidth={0.7}
                      />
                      {/* Cockpit */}
                      <Circle cx={-0.6} cy={0} r={1.2} fill="#07090d" />
                      {/* Wheels */}
                      <Rect x={2} y={-4.1} width={2.4} height={1.4} rx={0.4} fill="#11161f" />
                      <Rect x={2} y={2.7} width={2.4} height={1.4} rx={0.4} fill="#11161f" />
                      <Rect x={-5.5} y={-4.1} width={2.6} height={1.5} rx={0.4} fill="#11161f" />
                      <Rect x={-5.5} y={2.6} width={2.6} height={1.5} rx={0.4} fill="#11161f" />
                      {/* Rear Wing */}
                      <Rect x={-7} y={-3.6} width={1.4} height={7.2} rx={0.4} fill={car.color} />
                    </G>

                    {/* Driver Acronym Pill */}
                    <G transform={`translate(0, ${labelOffset})`}>
                      <Rect
                        x={isFocused ? -23 : -13}
                        y={-7}
                        width={isFocused ? 46 : 26}
                        height={12}
                        rx={3.5}
                        fill={isFocused ? car.color : 'rgba(7,9,13,0.9)'}
                        stroke={car.color}
                        strokeWidth={1}
                      />
                      <SvgText
                        x={0}
                        y={1.5}
                        fill={isFocused ? '#07090d' : '#f2f4f6'}
                        fontSize={isFocused ? 7.2 : 6.8}
                        fontWeight="800"
                        textAnchor="middle"
                      >
                        {isFocused
                          ? car.inPit
                            ? `${car.acronym}·PIT`
                            : `${car.acronym}·${car.sample.speed ?? 0}`
                          : car.acronym}
                      </SvgText>
                    </G>
                  </G>
                );
              })}
          </Svg>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    borderRadius: RADIUS.lg,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: COLORS.lineStrong,
    backgroundColor: '#080c12',
    position: 'relative',
  },
  containerFill: {
    flex: 1,
    borderRadius: 0,
    borderWidth: 0,
  },
  rightControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  topOverlay: {
    position: 'absolute',
    top: 10,
    left: 10,
    right: 10,
    zIndex: 10,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  modePill: {
    flexDirection: 'row',
    backgroundColor: 'rgba(11, 14, 19, 0.88)',
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    borderColor: COLORS.lineStrong,
    padding: 2,
  },
  modeBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADIUS.pill,
  },
  modeBtnActive: {
    backgroundColor: COLORS.accent,
  },
  modeBtnText: {
    color: COLORS.text3,
    fontSize: 11,
    fontWeight: '700',
  },
  modeBtnTextActive: {
    color: COLORS.onAccent,
  },
  zoomControls: {
    flexDirection: 'row',
    gap: 6,
  },
  iconBtn: {
    width: 30,
    height: 30,
    borderRadius: RADIUS.sm,
    backgroundColor: 'rgba(11, 14, 19, 0.88)',
    borderWidth: 1,
    borderColor: COLORS.lineStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  svgWrap: {
    flex: 1,
  },
  webWrap: {
    flex: 1,
  },
  webview: {
    flex: 1,
    backgroundColor: '#07090d',
  },
  webLoader: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(7, 9, 13, 0.82)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  webLoaderText: {
    color: COLORS.text2,
    fontSize: 12,
  },
  webErrorBox: {
    flex: 1,
    backgroundColor: '#07090d',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
    gap: 8,
  },
  webErrorTitle: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: '800',
  },
  webErrorSub: {
    color: COLORS.text3,
    fontSize: 11,
    textAlign: 'center',
  },
  webRetryBtn: {
    marginTop: 4,
    backgroundColor: COLORS.accent,
    borderRadius: RADIUS.pill,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  webRetryText: {
    color: COLORS.onAccent,
    fontSize: 12,
    fontWeight: '800',
  },
  emptyWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  emptyText: {
    color: COLORS.text4,
    fontSize: 12,
  },
});
