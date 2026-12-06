// ==============================
//  GlobeMap — MapLibre GL v6 Free 3D Satellite Globe (No API Key)
// ==============================
import * as maplibregl from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import 'maplibre-gl/dist/maplibre-gl.css';

maplibregl.setWorkerUrl(workerUrl);
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { createThreeTrackController, resolvePitDisplayCoord } from '../utils/threeTrackLayer.js';
import { circuitsToGeoJSON } from '../utils/data.js';
import { getCarSpriteCanvas } from '../utils/carSprite.js';
import { WarningIcon } from './Icons.jsx';

const ACCENT = '#ccff00';
const BG = '#0b0e13';
const EMPTY_FC = { type: 'FeatureCollection', features: [] };
const HOME_CENTER = [14, 30];
const BASE_CITY_FILTER = ['in', ['get', 'class'], ['literal', ['city', 'town']]];

const OPENFREEMAP_DARK_STYLE = {
  version: 8,
  projection: { type: 'globe' },
  light: {
    anchor: 'viewport',
    color: '#dbeafe',
    intensity: 0.42,
    position: [1.5, 210, 40],
  },
  glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
  sources: {
    openmaptiles: {
      type: 'vector',
      url: 'https://tiles.openfreemap.org/planet',
    },
  },
  layers: [
    {
      id: 'dark-bg',
      type: 'background',
      paint: {
        'background-color': '#090c12',
      },
    },
    {
      id: 'dark-water',
      type: 'fill',
      source: 'openmaptiles',
      'source-layer': 'water',
      paint: {
        'fill-color': '#0d1522',
      },
    },
    {
      id: 'dark-landuse',
      type: 'fill',
      source: 'openmaptiles',
      'source-layer': 'landuse',
      minzoom: 11,
      paint: {
        'fill-color': '#0d121a',
        'fill-opacity': 0.85,
      },
    },
    {
      id: 'dark-park',
      type: 'fill',
      source: 'openmaptiles',
      'source-layer': 'park',
      minzoom: 11,
      paint: {
        'fill-color': '#0e161d',
        'fill-opacity': 0.7,
      },
    },
    {
      id: 'dark-roads',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'transportation',
      minzoom: 10,
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: {
        'line-color': '#182130',
        'line-width': ['interpolate', ['linear'], ['zoom'], 10, 0.5, 13, 1.1, 16, 2.4, 18, 3.8],
        'line-opacity': ['interpolate', ['linear'], ['zoom'], 10, 0.25, 12, 0.9],
      },
    },
    {
      id: 'dark-pitlane',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'transportation',
      minzoom: 15.2,
      filter: ['==', ['get', 'class'], 'raceway'],
      paint: {
        'line-color': '#eab308',
        'line-dasharray': [2.2, 2.2],
        'line-width': ['interpolate', ['linear'], ['zoom'], 15.2, 1.5, 17.5, 3.2],
        'line-opacity': ['interpolate', ['linear'], ['zoom'], 15.2, 0.2, 16, 0.82],
      },
    },
    {
      id: 'dark-pitlane-label',
      type: 'symbol',
      source: 'openmaptiles',
      'source-layer': 'transportation',
      minzoom: 15.6,
      filter: ['==', ['get', 'class'], 'raceway'],
      layout: {
        'symbol-placement': 'line',
        'symbol-spacing': 260,
        'text-field': 'PIT LANE',
        'text-font': ['Noto Sans Bold'],
        'text-size': 10.5,
        'text-letter-spacing': 0.14,
      },
      paint: {
        'text-color': '#eab308',
        'text-halo-color': '#090c12',
        'text-halo-width': 1.5,
        'text-opacity': ['interpolate', ['linear'], ['zoom'], 15.6, 0, 16.2, 0.9],
      },
    },
    {
      id: 'dark-buildings',
      type: 'fill-extrusion',
      source: 'openmaptiles',
      'source-layer': 'building',
      minzoom: 13.5,
      paint: {
        'fill-extrusion-color': '#1e2736',
        'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 10],
        'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
        'fill-extrusion-opacity': ['interpolate', ['linear'], ['zoom'], 13.5, 0, 14.5, 0.88],
      },
    },
    {
      id: 'boundary-country',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'boundary',
      filter: ['all', ['==', ['get', 'admin_level'], 2], ['!=', ['get', 'maritime'], 1]],
      paint: {
        'line-color': 'rgba(255, 255, 255, 0.28)',
        'line-width': ['interpolate', ['linear'], ['zoom'], 1, 0.6, 6, 1.2],
      },
    },
    {
      id: 'place-city',
      type: 'symbol',
      source: 'openmaptiles',
      'source-layer': 'place',
      minzoom: 3.5,
      maxzoom: 12,
      filter: BASE_CITY_FILTER,
      layout: {
        'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name_en'], ['get', 'name']],
        'text-font': ['Noto Sans Regular'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 4, 10, 10, 13],
        'text-max-width': 8,
      },
      paint: {
        'text-color': 'rgba(242, 244, 246, 0.78)',
        'text-halo-color': BG,
        'text-halo-width': 1.2,
      },
    },
    {
      id: 'place-country',
      type: 'symbol',
      source: 'openmaptiles',
      'source-layer': 'place',
      minzoom: 2,
      maxzoom: 7,
      filter: ['==', ['get', 'class'], 'country'],
      layout: {
        'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name_en'], ['get', 'name']],
        'text-font': ['Noto Sans Bold'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 2, 10, 5, 13],
        'text-transform': 'uppercase',
        'text-letter-spacing': 0.1,
        'text-max-width': 7,
        'text-pitch-alignment': 'map',
      },
      paint: {
        'text-color': 'rgba(255, 255, 255, 0.68)',
        'text-halo-color': BG,
        'text-halo-width': 1.2,
      },
    },
  ],
};

const isMobileMQ = () => window.matchMedia('(max-width: 640px)').matches;
const isCoarseMQ = () => window.matchMedia('(pointer: coarse)').matches;

const GlobeMap = forwardRef(function GlobeMap(
  {
    circuits,
    byId,
    outlines,
    speedTrack,
    kmlTrack,
    circuit3dActive,
    autoPitch3d,
    telemetryActive,
    embedMode = false,
    selected,
    hoveredId,
    view,
    panelRef,
    onSelectCircuit,
    onHoverCircuit,
    onInteract,
  },
  ref
) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const popupRef = useRef(null);
  const mapLoadedRef = useRef(false);
  const prevSelectedRef = useRef(null);
  const prevHoveredRef = useRef(null);
  const prev3dActiveRef = useRef(false);
  const prevAutoPitchRef = useRef(false);
  const provisionalFrameRef = useRef(false);
  const userMovedRef = useRef(false);
  const pendingFlyRef = useRef(null);
  const pendingCarsRef = useRef([]);
  const carsCanvasRef = useRef(null);
  const threeCtrlRef = useRef(null);
  if (!threeCtrlRef.current) {
    threeCtrlRef.current = createThreeTrackController();
  }
  const onboardBearingRef = useRef(0);
  const followStateRef = useRef({
    lastTs: 0,
    transitionUntil: 0,
    zoomLocked: false,
    padKey: '',
  });

  const latestRef = useRef({
    circuits,
    byId,
    outlines,
    speedTrack,
    kmlTrack,
    circuit3dActive,
    autoPitch3d,
    telemetryActive,
    embedMode,
    selected,
    view,
    onSelectCircuit,
    onHoverCircuit,
    onInteract,
  });
  latestRef.current = {
    circuits,
    byId,
    outlines,
    speedTrack,
    kmlTrack,
    circuit3dActive,
    autoPitch3d,
    telemetryActive,
    embedMode,
    selected,
    view,
    onSelectCircuit,
    onHoverCircuit,
    onInteract,
  };

  const [mapError, setMapError] = useState(null);

  const getMapSize = () => {
    const el = containerRef.current;
    return {
      w: (el && el.clientWidth) || window.innerWidth,
      h: (el && el.clientHeight) || window.innerHeight,
    };
  };

  const getMapPadding = () => {
    const panelEl = panelRef && panelRef.current;
    const panelVisible = Boolean(
      panelEl && !panelEl.hidden && panelEl.offsetWidth > 0 && panelEl.offsetHeight > 0
    );
    if (isMobileMQ()) {
      return {
        top: latestRef.current.view === 'detail' ? 96 : 80,
        bottom: panelVisible ? panelEl.offsetHeight : 0,
        left: 0,
        right: 0,
      };
    }
    const towerEl = !panelVisible ? document.querySelector('.live-tower') : null;
    const leftEdge = panelVisible
      ? Math.round(panelEl.getBoundingClientRect().right)
      : towerEl
        ? Math.round(towerEl.getBoundingClientRect().right)
        : 0;
    const bannerEl = !panelVisible ? document.querySelector('.live-tv-banner') : null;
    return {
      top: bannerEl ? Math.round(bannerEl.getBoundingClientRect().bottom) + 8 : 0,
      bottom: latestRef.current.telemetryActive ? 205 : 0,
      left: leftEdge,
      right: 0,
    };
  };

  const getInnerPadding = () => {
    const pad = getMapPadding();
    const dim = getMapSize();
    let margin = isMobileMQ()
      ? { top: 16, bottom: 24, left: 24, right: 24 }
      : { top: 64, bottom: 64, left: 48, right: 64 };

    if (dim.w - pad.left - pad.right - margin.left - margin.right < 200) {
      margin = { ...margin, left: 16, right: 16 };
    }
    if (dim.h - pad.top - pad.bottom - margin.top - margin.bottom < 160) {
      margin = { ...margin, top: 8, bottom: 8 };
    }

    if (
      dim.w - pad.left - pad.right - margin.left - margin.right > 120 &&
      dim.h - pad.top - pad.bottom - margin.top - margin.bottom > 120
    ) {
      return {
        top: pad.top + margin.top,
        bottom: pad.bottom + margin.bottom,
        left: pad.left + margin.left,
        right: pad.right + margin.right,
      };
    }
    return null;
  };

  const computeHomeZoom = () => {
    const dim = getMapSize();
    const pad = getMapPadding();
    return Math.min(
      2.4,
      Math.max(
        0.1,
        Math.log2(
          Math.max(
            140,
            0.86 * Math.min(dim.w - pad.left - pad.right, dim.h - pad.top - pad.bottom)
          ) / 195
        )
      )
    );
  };

  const cameraForBounds = (bbox, maxZoom) => {
    const map = mapRef.current;
    const inner = getInnerPadding();
    if (!map || !inner) return null;
    const cam = map.cameraForBounds(bbox, { padding: inner, maxZoom, absolutePadding: true });
    return cam ? { center: cam.center, zoom: cam.zoom, padding: inner } : null;
  };

  const flyToCircuit = (circuit, { immediate = false } = {}) => {
    const map = mapRef.current;
    if (!map || !circuit) return;
    const wantPitch = Boolean(latestRef.current.autoPitch3d);
    if (!mapLoadedRef.current) {
      pendingFlyRef.current = { circuit, immediate };
      if (wantPitch || latestRef.current.embedMode) {
        map.jumpTo({
          center: [circuit.lon, circuit.lat],
          zoom: 12.2,
          bearing: wantPitch ? -18 : 0,
          pitch: wantPitch ? 52 : 0,
        });
      }
      return;
    }
    pendingFlyRef.current = null;
    const bounded = circuit.bbox && cameraForBounds(circuit.bbox, 16.5);
    const fallback = {
      center: [circuit.lon, circuit.lat],
      zoom: 14,
      padding: getInnerPadding() || getMapPadding(),
    };
    const targetPose = {
      ...(bounded || fallback),
      bearing: wantPitch ? -18 : 0,
      pitch: wantPitch ? 52 : 0,
    };
    provisionalFrameRef.current = !bounded;
    userMovedRef.current = false;
    const curZoom = map.getZoom();
    const snap = immediate || (latestRef.current.embedMode && curZoom < 5);
    if (snap) {
      map.jumpTo(targetPose);
    } else if (curZoom < 9) {
      // Skip crossing 10+ intermediate planet vector tile zoom levels across the globe
      map.jumpTo({
        center: targetPose.center,
        zoom: 12.0,
        padding: targetPose.padding,
        bearing: 0,
        pitch: wantPitch ? 15 : 0,
      });
      map.flyTo({ ...targetPose, duration: 680, curve: 1.05, essential: true });
    } else {
      map.flyTo({ ...targetPose, duration: 850, curve: 1.05, essential: true });
    }
  };

  const flyHome = (lng = HOME_CENTER[0], animate = true) => {
    const map = mapRef.current;
    if (!map) return;
    const opts = {
      center: [lng, HOME_CENTER[1]],
      zoom: computeHomeZoom(),
      padding: getMapPadding(),
      bearing: 0,
      pitch: 0,
    };
    animate ? map.flyTo(opts) : map.jumpTo(opts);
  };

  // Deduplicate base city labels matching F1 circuit locations
  const applyCityLabelFilter = () => {
    const map = mapRef.current;
    const list = latestRef.current.circuits;
    if (!map || !list.length || !map.getLayer('place-city')) return;
    const names = list.map((c) => c.location);
    map.setFilter('place-city', [
      'all',
      BASE_CITY_FILTER,
      [
        '!',
        [
          'in',
          ['coalesce', ['get', 'name:en'], ['get', 'name_en'], ['get', 'name']],
          ['literal', names],
        ],
      ],
    ]);
  };

  const applyPaddingIfChanged = (pad) => {
    const map = mapRef.current;
    if (!map || !pad) return;
    const key = `${Math.round(pad.top || 0)},${Math.round(pad.bottom || 0)},${Math.round(pad.left || 0)},${Math.round(pad.right || 0)}`;
    if (followStateRef.current.padKey !== key) {
      followStateRef.current.padKey = key;
      map.setPadding(pad);
    }
  };

  const drawCarsCanvas = () => {
    const canvas = carsCanvasRef.current;
    const map = mapRef.current;
    if (!canvas || !map || !mapLoadedRef.current) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const container = map.getContainer();
    const rectW = (container && container.clientWidth) || window.innerWidth;
    const rectH = (container && container.clientHeight) || window.innerHeight;
    const pxW = Math.max(1, Math.round(rectW * dpr));
    const pxH = Math.max(1, Math.round(rectH * dpr));
    if (canvas.width !== pxW || canvas.height !== pxH) {
      canvas.width = pxW;
      canvas.height = pxH;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, rectW, rectH);

    const features = pendingCarsRef.current;
    threeCtrlRef.current?.updateCars(features || [], { repaint: false });
    if (!features || !features.length) return;
    const zoom = map.getZoom();
    if (zoom < 9.5) return;

    const zoomScale =
      zoom <= 13
        ? 0.34
        : zoom <= 16
          ? 0.34 + ((zoom - 13) / 3) * (0.64 - 0.34)
          : zoom <= 18
            ? 0.64 + ((zoom - 16) / 2) * (0.94 - 0.64)
            : 0.94;

    const items = [];
    for (let i = 0; i < features.length; i += 1) {
      const f = features[i];
      const coords = f && f.geometry && f.geometry.coordinates;
      const props = f && f.properties;
      if (!coords || !props) continue;

      const carKey = props.isSafetyCar
        ? 'SC'
        : String(props.driverNumber ?? props.id ?? props.rank ?? props.acronym ?? i);
      const synced = threeCtrlRef.current?.getDisplayCoord?.(carKey);
      let lon = synced ? synced[0] : coords[0];
      let lat = synced ? synced[1] : coords[1];
      if (!synced && props.inPit && !props.isSafetyCar) {
        [lon, lat] = resolvePitDisplayCoord(map, lon, lat, props.bearing);
      }
      const p0 = map.project([lon, lat]);
      if (!Number.isFinite(p0.x) || !Number.isFinite(p0.y)) continue;
      if (p0.x < -80 || p0.x > rectW + 80 || p0.y < -80 || p0.y > rectH + 80) continue;

      const rad = ((Number(props.bearing) || 0) * Math.PI) / 180;
      const cosLat = Math.max(0.2, Math.cos((lat * Math.PI) / 180));
      const dLat = 6 / 111320;
      const dLon = 6 / (111320 * cosLat);
      const pFwd = map.project([lon + Math.sin(rad) * dLon, lat + Math.cos(rad) * dLat]);
      const pRight = map.project([lon + Math.cos(rad) * dLon, lat - Math.sin(rad) * dLat]);
      const fx = pFwd.x - p0.x;
      const fy = pFwd.y - p0.y;
      const rx = pRight.x - p0.x;
      const ry = pRight.y - p0.y;
      const groundUnit = Math.max(Math.hypot(fx, fy), Math.hypot(rx, ry), 0.01);
      const isFocused = props.focused === 1;
      const halfH = 32 * zoomScale * (isFocused ? 1.15 : 0.98);

      items.push({
        p0,
        ux: fx / groundUnit,
        uy: fy / groundUnit,
        vx: rx / groundUnit,
        vy: ry / groundUnit,
        halfH,
        isFocused,
        isSafetyCar: Boolean(props.isSafetyCar),
        rank: Number.isFinite(props.rank) ? props.rank : i + 1,
        color: props.color || '#ccff00',
        label: props.label || '',
      });
    }

    const drawFinishPill = () => {
      const fin = threeCtrlRef.current?.getFinishPoint?.();
      if (!fin) return;
      const fp = map.project(fin);
      if (!Number.isFinite(fp.x) || !Number.isFinite(fp.y)) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(fp.x - 30, fp.y - 11, 60, 22, 6);
      else ctx.rect(fp.x - 30, fp.y - 11, 60, 22);
      ctx.fillStyle = 'rgba(13, 18, 26, 0.92)';
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
      ctx.stroke();
      ctx.font = '600 11px Inter, system-ui, -apple-system, sans-serif';
      ctx.fillStyle = '#e5ebf4';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('🏁 Finish', fp.x, fp.y + 0.5);
    };

    if (!items.length) {
      drawFinishPill();
      return;
    }
    drawFinishPill();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    for (const it of items) {
      if (!it.isFocused) continue;
      const rHalo = it.halfH * (threeCtrlRef.current?.has3dCars() ? 0.62 : 0.92);
      ctx.save();
      ctx.setTransform(
        dpr * it.vx * rHalo,
        dpr * it.vy * rHalo,
        dpr * -it.ux * rHalo,
        dpr * -it.uy * rHalo,
        dpr * it.p0.x,
        dpr * it.p0.y
      );
      ctx.globalAlpha = 0.34;
      ctx.fillStyle = it.color;
      ctx.beginPath();
      ctx.arc(0, 0, 1, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    const drawOrder = [...items].sort(
      (a, b) => a.p0.y - b.p0.y || (a.isFocused ? 1 : 0) - (b.isFocused ? 1 : 0)
    );
    for (const it of drawOrder) {
      if (it.isSafetyCar && threeCtrlRef.current?.has3dSafetyCar?.()) continue;
      const sprite = getCarSpriteCanvas(it.color);
      const sc = it.halfH / 128;
      ctx.setTransform(
        dpr * it.vx * sc,
        dpr * it.vy * sc,
        dpr * -it.ux * sc,
        dpr * -it.uy * sc,
        dpr * it.p0.x,
        dpr * it.p0.y
      );
      ctx.drawImage(sprite, -64, -128, 128, 256);
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 3.2;
    ctx.strokeStyle = '#080b10';

    const labelOrder = [...items].sort((a, b) => a.rank - b.rank);
    const placed = [];
    for (const it of labelOrder) {
      if (it.isFocused) {
        const bodyV = Math.max(18, it.halfH * (Math.abs(it.uy) + 0.42 * Math.abs(it.vy)) + 6);
        placed.push({
          l: it.p0.x - 30,
          r: it.p0.x + 30,
          t: it.p0.y - bodyV,
          b: it.p0.y + bodyV,
        });
      }
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const it of labelOrder) {
      if (!it.label) continue;
      const fontSize = it.isFocused ? 11.5 : 10;
      ctx.font = `700 ${fontSize}px Inter, system-ui, -apple-system, sans-serif`;
      const textW = ctx.measureText(it.label).width;
      const padX = it.isFocused ? 7 : 5;
      const pillW = Math.ceil(textW + padX * 2);
      const pillH = it.isFocused ? 20 : 17;
      const screenHalfV = it.halfH * (Math.abs(it.uy) + 0.42 * Math.abs(it.vy));
      const topExt = Math.max(12, screenHalfV + 6);
      const cx = it.p0.x;
      const py = it.p0.y - topExt - pillH;
      const px = cx - pillW / 2;
      const box = { l: px - 2, r: px + pillW + 2, t: py - 2, b: py + pillH + 2 };

      if (!it.isFocused) {
        let overlaps = false;
        for (const p of placed) {
          if (box.l < p.r && box.r > p.l && box.t < p.b && box.b > p.t) {
            overlaps = true;
            break;
          }
        }
        if (overlaps) continue;
      }
      placed.push({ ...box, b: Math.max(box.b, it.p0.y + 8) });

      ctx.beginPath();
      if (ctx.roundRect) {
        ctx.roundRect(px, py, pillW, pillH, 5);
      } else {
        ctx.rect(px, py, pillW, pillH);
      }
      ctx.fillStyle = it.isFocused ? it.color : 'rgba(10, 14, 21, 0.92)';
      ctx.fill();
      ctx.lineWidth = it.isFocused ? 1.2 : 1.5;
      ctx.strokeStyle = it.isFocused ? 'rgba(255, 255, 255, 0.45)' : it.color;
      ctx.stroke();

      let textColor = '#f4f7fb';
      if (it.isFocused) {
        const hex = String(it.color || '').replace('#', '');
        if (hex.length === 6) {
          const r = parseInt(hex.slice(0, 2), 16);
          const g = parseInt(hex.slice(2, 4), 16);
          const b = parseInt(hex.slice(4, 6), 16);
          const luma = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
          if (luma > 0.62) textColor = '#080b10';
        }
      }
      ctx.fillStyle = textColor;
      ctx.fillText(it.label, cx, py + pillH / 2 + 0.5);
    }
  };

  useImperativeHandle(ref, () => ({
    flyToCircuit,
    flyHome,
    zoomIn: () => mapRef.current && mapRef.current.zoomIn(),
    zoomOut: () => mapRef.current && mapRef.current.zoomOut(),
    getCenterLng: () => (mapRef.current ? mapRef.current.getCenter().lng : HOME_CENTER[0]),
    easeToDetailPadding: (circuit) => {
      const map = mapRef.current;
      if (!map) return;
      const apply = () => {
        const bounded =
          !userMovedRef.current && circuit && circuit.bbox && cameraForBounds(circuit.bbox, 16.5);
        if (bounded && bounded.zoom < map.getZoom() - 0.01) {
          map.easeTo({ ...bounded, duration: 300 });
        } else {
          map.easeTo({
            padding: getInnerPadding() || getMapPadding(),
            duration: 300,
          });
        }
      };
      if (map.isMoving()) {
        map.once('moveend', apply);
      } else {
        apply();
      }
    },
    updateTelemetryCars: (features, followTarget) => {
      pendingCarsRef.current = features || [];
      const map = mapRef.current;
      if (!map || !mapLoadedRef.current) return;

      const isObj = Boolean(followTarget && !Array.isArray(followTarget));
      const lngLat = followTarget ? (isObj ? followTarget.lngLat : followTarget) : null;
      if (!lngLat) {
        drawCarsCanvas();
        return;
      }

      const isOnboard = Boolean(isObj && followTarget.onboard);
      const curZoom = map.getZoom();
      const curPitch = map.getPitch();
      const curBearing = map.getBearing();
      const curCenter = map.getCenter();
      const now = performance.now();
      const fst = followStateRef.current;

      const computeTargetPose = (dtSec) => {
        if (isOnboard) {
          const rawHeading = Number.isFinite(followTarget.heading)
            ? followTarget.heading
            : onboardBearingRef.current;
          const delta = ((rawHeading - onboardBearingRef.current + 540) % 360) - 180;
          const smoothBearing =
            Math.abs(delta) < 0.04
              ? rawHeading
              : (onboardBearingRef.current + delta * (1 - Math.exp(-dtSec * 7)) + 360) % 360;
          onboardBearingRef.current = smoothBearing;

          const rad = (smoothBearing * Math.PI) / 180;
          const cosLat = Math.max(0.2, Math.cos((lngLat[1] * Math.PI) / 180));
          const center = [
            lngLat[0] + (44 * Math.sin(rad)) / (111320 * cosLat),
            lngLat[1] + (44 * Math.cos(rad)) / 111320,
          ];
          const basePad = getInnerPadding() || getMapPadding();
          return {
            center,
            zoom:
              curZoom < 17.4 ? curZoom + (17.5 - curZoom) * (1 - Math.exp(-dtSec * 7)) : curZoom,
            pitch:
              Math.abs(70 - curPitch) < 0.08
                ? 70
                : curPitch + (70 - curPitch) * (1 - Math.exp(-dtSec * 7)),
            bearing: smoothBearing,
            padding: { top: 80, bottom: 165, left: basePad.left || 0, right: 0 },
          };
        }

        const basePad = getInnerPadding() || getMapPadding();
        let nextZoom = curZoom;
        if (!fst.zoomLocked) {
          if (curZoom >= 15.5) {
            fst.zoomLocked = true;
          } else {
            nextZoom = Math.min(15.6, curZoom + (15.6 - curZoom) * (1 - Math.exp(-dtSec * 6.5)));
          }
        }
        const nextPitch =
          Math.abs(50 - curPitch) < 0.08
            ? 50
            : curPitch + (50 - curPitch) * (1 - Math.exp(-dtSec * 6.5));
        const bDelta = ((-curBearing + 540) % 360) - 180;
        const nextBearing =
          Math.abs(bDelta) < 0.08
            ? 0
            : (curBearing + bDelta * (1 - Math.exp(-dtSec * 8)) + 360) % 360;

        return {
          center: lngLat,
          zoom: nextZoom,
          pitch: nextPitch,
          bearing: nextBearing,
          padding: basePad,
        };
      };

      // If globe fly-in is still far out, let an active flyTo finish or snap-zoom cleanly
      if (curZoom < 11.5) {
        if (!map.isMoving() && now >= fst.transitionUntil) {
          const b = isOnboard
            ? Number.isFinite(followTarget.heading)
              ? followTarget.heading
              : onboardBearingRef.current
            : 0;
          if (isOnboard) onboardBearingRef.current = b;
          const pose = computeTargetPose(0.05);
          applyPaddingIfChanged(pose.padding);
          if (curZoom < 9) {
            map.jumpTo({
              center: pose.center,
              zoom: 12.2,
              pitch: 20,
              bearing: b,
            });
          }
          fst.transitionUntil = now + 680;
          map.flyTo({
            center: pose.center,
            zoom: isOnboard ? 17.5 : 15.6,
            pitch: isOnboard ? 70 : 50,
            bearing: b,
            duration: 650,
            essential: true,
          });
        }
        if (!map.isMoving()) drawCarsCanvas();
        return;
      }

      if (now < fst.transitionUntil) {
        if (!map.isMoving()) drawCarsCanvas();
        return;
      }

      const dt = fst.lastTs ? Math.min(0.05, Math.max(0.004, (now - fst.lastTs) / 1000)) : 0.016;
      fst.lastTs = now;
      const pose = computeTargetPose(dt);
      applyPaddingIfChanged(pose.padding);

      // Smoothly pan only on large telemetry jumps (lap wraps / distant driver switches)
      const distDeg = Math.hypot(pose.center[0] - curCenter.lng, pose.center[1] - curCenter.lat);
      if (distDeg > 0.006) {
        fst.transitionUntil = now + 380;
        map.easeTo({
          center: pose.center,
          zoom: isOnboard ? Math.max(curZoom, 17.5) : Math.max(curZoom, 15.6),
          pitch: isOnboard ? 70 : 50,
          bearing: pose.bearing,
          duration: 360,
        });
        return;
      }

      const bDiff = Math.abs(((pose.bearing - curBearing + 540) % 360) - 180);
      const camChanged =
        distDeg > 1e-8 ||
        Math.abs(pose.zoom - curZoom) > 1e-4 ||
        Math.abs(pose.pitch - curPitch) > 0.01 ||
        bDiff > 0.02;

      if (camChanged) {
        map.jumpTo({
          center: pose.center,
          zoom: pose.zoom,
          pitch: pose.pitch,
          bearing: pose.bearing,
        });
      } else {
        drawCarsCanvas();
      }
    },
    setFollowCam: (enabled, followTarget) => {
      const map = mapRef.current;
      if (!map) return;
      const isObj = Boolean(followTarget && !Array.isArray(followTarget));
      const lngLat = isObj ? followTarget.lngLat : followTarget;
      const isOnboard = Boolean(isObj && followTarget.onboard);
      const fst = followStateRef.current;
      fst.zoomLocked = false;
      fst.lastTs = performance.now();

      if (enabled && lngLat) {
        fst.transitionUntil = performance.now() + 560;
        const basePad = getInnerPadding() || getMapPadding();
        if (isOnboard) {
          const b = Number.isFinite(followTarget.heading)
            ? followTarget.heading
            : onboardBearingRef.current;
          onboardBearingRef.current = b;
          const rad = (b * Math.PI) / 180;
          const cosLat = Math.max(0.2, Math.cos((lngLat[1] * Math.PI) / 180));
          const aimLngLat = [
            lngLat[0] + (44 * Math.sin(rad)) / (111320 * cosLat),
            lngLat[1] + (44 * Math.cos(rad)) / 111320,
          ];
          const obPad = { top: 80, bottom: 165, left: basePad.left || 0, right: 0 };
          applyPaddingIfChanged(obPad);
          map.easeTo({
            center: aimLngLat,
            zoom: Math.max(map.getZoom(), 17.5),
            pitch: 70,
            bearing: b,
            duration: 550,
            padding: obPad,
          });
        } else {
          applyPaddingIfChanged(basePad);
          map.easeTo({
            center: lngLat,
            zoom: Math.max(map.getZoom(), 15.6),
            pitch: 50,
            bearing: 0,
            duration: 550,
            padding: basePad,
          });
        }
      } else {
        fst.transitionUntil = 0;
        const c = latestRef.current.selected;
        if (map.getZoom() < 11.5) {
          if (c && !map.isMoving()) {
            flyToCircuit(c);
          }
          return;
        }
        const bounded = c && c.bbox && cameraForBounds(c.bbox, 16.5);
        const pad = (bounded && bounded.padding) || getInnerPadding() || getMapPadding();
        applyPaddingIfChanged(pad);
        if (bounded) {
          map.easeTo({ ...bounded, pitch: 0, bearing: 0, duration: 500 });
        } else {
          map.easeTo({ pitch: 0, bearing: 0, duration: 500 });
        }
      }
    },
  }));

  const hideTooltip = () => {
    if (popupRef.current && popupRef.current.isOpen()) {
      popupRef.current.remove();
    }
  };

  const showTooltip = (circuit, cluster) => {
    const map = mapRef.current;
    const popup = popupRef.current;
    if (!map || !popup || !circuit) return;

    const wrap = document.createElement('div');
    const titleRow = document.createElement('div');
    titleRow.className = 'tip-title';
    const strong = document.createElement('strong');
    const nameEl = document.createElement('div');
    nameEl.className = 'tip-name';
    const actionEl = document.createElement('div');
    actionEl.className = 'tip-action';

    if (cluster) {
      strong.textContent = `${cluster.length} circuits here`;
      titleRow.append(strong);
      nameEl.textContent = cluster.map((c) => c.location).join(' · ');
      actionEl.textContent = 'Click to zoom in';
    } else {
      strong.textContent = circuit.location;
      const ccEl = document.createElement('span');
      ccEl.className = 'tip-cc';
      ccEl.textContent = circuit.cc;
      titleRow.append(strong, ccEl);
      nameEl.textContent = circuit.name;
      actionEl.textContent =
        latestRef.current.selected && latestRef.current.selected.id === circuit.id
          ? 'Selected'
          : 'Click to fly in';
    }

    wrap.append(titleRow, nameEl, actionEl);
    popup.setLngLat([circuit.lon, circuit.lat]).setDOMContent(wrap);
    if (!popup.isOpen()) popup.addTo(map);
  };

  const queryNearby = (point, radius) => {
    const map = mapRef.current;
    if (!map || !map.getLayer('loc-dot') || map.getZoom() >= 10) return [];
    const box = [
      [point.x - radius, point.y - radius],
      [point.x + radius, point.y + radius],
    ];
    const hits = new Map();
    for (const feat of map.queryRenderedFeatures(box, {
      layers: ['loc-dot'],
    })) {
      const id = feat.properties && feat.properties.id;
      const c = latestRef.current.byId.get(id);
      if (!c || hits.has(c.id)) continue;
      const proj = map.project([c.lon, c.lat]);
      hits.set(c.id, {
        id: c.id,
        dist: Math.hypot(proj.x - point.x, proj.y - point.y),
      });
    }
    return [...hits.values()].sort((a, b) => a.dist - b.dist);
  };

  const isCrowded = (hits) => {
    const map = mapRef.current;
    if (!map || hits.length < 2 || map.getZoom() >= 7) return false;
    return isCoarseMQ() || hits[0].dist > 4 || hits[1].dist - hits[0].dist < 6;
  };

  // Initialize free MapLibre GL globe once
  useEffect(() => {
    let map;
    try {
      map = new maplibregl.Map({
        container: containerRef.current,
        style: OPENFREEMAP_DARK_STYLE,
        center: HOME_CENTER,
        zoom: computeHomeZoom(),
        maxZoom: 20.5,
        maxPitch: 78,
        fadeDuration: 0,
        dragRotate: false,
        pitchWithRotate: false,
        touchPitch: false,
        attributionControl: false,
      });
    } catch (err) {
      console.error('Map failed to start:', err);
      setMapError('The map couldn’t start. Your browser may have WebGL turned off.');
      return;
    }

    mapRef.current = map;
    const carsCanvas = document.createElement('canvas');
    carsCanvas.className = 'telemetry-cars-canvas';
    carsCanvas.setAttribute('aria-hidden', 'true');
    map.getCanvasContainer().appendChild(carsCanvas);
    carsCanvasRef.current = carsCanvas;
    map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-left');
    map.touchZoomRotate.disableRotation();
    map.keyboard.disableRotation();
    map.setPadding(getMapPadding());

    const popup = new maplibregl.Popup({
      closeButton: false,
      closeOnClick: false,
      focusAfterOpen: false,
      offset: 14,
      maxWidth: '320px',
      className: 'marker-tip',
    });
    popupRef.current = popup;

    const handleStyleLoad = () => {
      try {
        map.setProjection({ type: 'globe' });
        map.setSky({
          'sky-color': '#06080c',
          'horizon-color': '#1c2434',
          'fog-color': '#0e1218',
          'fog-ground-blend': 0.5,
          'horizon-fog-blend': 0.5,
          'sky-horizon-blend': 0.4,
          'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 1, 5, 0.9, 7, 0],
        });
      } catch (err) {
        console.warn('Globe sky/projection notice:', err);
      }

      if (!map.getSource('f1-outlines')) {
        map.addSource('f1-outlines', {
          type: 'geojson',
          data: latestRef.current.outlines || EMPTY_FC,
        });
        map.addLayer({
          id: 'circuit-outlines',
          type: 'line',
          source: 'f1-outlines',
          minzoom: 7,
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: {
            'line-color': ACCENT,
            'line-width': ['interpolate', ['linear'], ['zoom'], 9, 2, 13, 4.5, 16, 7],
            'line-opacity': 0.85,
          },
        });
      }

      if (!map.getSource('f1-points')) {
        const list = latestRef.current.circuits;
        map.addSource('f1-points', {
          type: 'geojson',
          data: list.length ? circuitsToGeoJSON(list) : EMPTY_FC,
          promoteId: 'id',
        });

        const sel = ['boolean', ['feature-state', 'selected'], false];
        const mobile = isMobileMQ();
        const fadeOut = (v) => ['interpolate', ['linear'], ['zoom'], 9, v, 10.5, 0];

        map.addLayer({
          id: 'loc-halo',
          type: 'circle',
          source: 'f1-points',
          maxzoom: 11,
          paint: {
            'circle-radius': ['interpolate', ['linear'], ['zoom'], 1, mobile ? 5 : 7, 6, 11],
            'circle-color': ACCENT,
            'circle-opacity': fadeOut(0.18),
            'circle-pitch-alignment': 'map',
          },
        });

        map.addLayer({
          id: 'loc-ring',
          type: 'circle',
          source: 'f1-points',
          maxzoom: 11,
          paint: {
            'circle-radius': ['case', sel, 15, 12],
            'circle-color': 'rgba(0, 0, 0, 0)',
            'circle-stroke-color': ACCENT,
            'circle-stroke-width': 2,
            'circle-stroke-opacity': [
              'interpolate',
              ['linear'],
              ['zoom'],
              9,
              ['case', ['any', sel, ['boolean', ['feature-state', 'hover'], false]], 1, 0],
              10.5,
              0,
            ],
            'circle-pitch-alignment': 'map',
          },
        });

        map.addLayer({
          id: 'loc-dot',
          type: 'circle',
          source: 'f1-points',
          maxzoom: 11,
          paint: {
            'circle-radius': [
              'interpolate',
              ['linear'],
              ['zoom'],
              1,
              ['case', sel, mobile ? 4.5 : 6, mobile ? 2.75 : 3.5],
              6,
              ['case', sel, 8, 5.5],
            ],
            'circle-color': ACCENT,
            'circle-stroke-color': BG,
            'circle-stroke-width': 1.5,
            'circle-opacity': fadeOut(1),
            'circle-stroke-opacity': fadeOut(1),
            'circle-pitch-alignment': 'map',
          },
        });

        map.addLayer({
          id: 'loc-label',
          type: 'symbol',
          source: 'f1-points',
          minzoom: 2.5,
          maxzoom: 11,
          layout: {
            'text-field': ['get', 'location'],
            'text-font': ['Noto Sans Bold'],
            'text-size': 13,
            'text-offset': [0, 1.1],
            'text-anchor': 'top',
          },
          paint: {
            'text-color': '#ffffff',
            'text-halo-color': BG,
            'text-halo-width': 1.3,
            'text-opacity': fadeOut(1),
          },
        });

        if (latestRef.current.selected) {
          map.setFeatureState(
            { source: 'f1-points', id: latestRef.current.selected.id },
            { selected: true }
          );
          prevSelectedRef.current = latestRef.current.selected.id;
        }
      }

      if (!map.getSource('telemetry-speed')) {
        map.addSource('telemetry-speed', {
          type: 'geojson',
          data: latestRef.current.speedTrack || EMPTY_FC,
        });
        map.addLayer({
          id: 'telemetry-speed-casing',
          type: 'line',
          source: 'telemetry-speed',
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: {
            'line-color': '#05080d',
            'line-width': ['interpolate', ['linear'], ['zoom'], 12, 6, 16, 10],
            'line-opacity': 0.65,
          },
        });
        map.addLayer({
          id: 'telemetry-speed-line',
          type: 'line',
          source: 'telemetry-speed',
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: {
            'line-color': [
              'interpolate',
              ['linear'],
              ['get', 'speed'],
              70,
              '#ff335f',
              140,
              '#ffb020',
              220,
              '#ccff00',
              300,
              '#00ffa3',
            ],
            'line-width': ['interpolate', ['linear'], ['zoom'], 12, 3.5, 16, 6],
            'line-opacity': 0.96,
          },
        });
      }

      if (!map.getLayer('three-circuit-3d') && threeCtrlRef.current) {
        map.addLayer(threeCtrlRef.current.customLayer);
      }

      applyCityLabelFilter();

      const firstLoad = !mapLoadedRef.current;
      mapLoadedRef.current = true;

      const pending = pendingFlyRef.current;
      pendingFlyRef.current = null;
      if (pending?.circuit) {
        flyToCircuit(pending.circuit, {
          immediate: Boolean(pending.immediate || latestRef.current.embedMode),
        });
      } else if (latestRef.current.selected) {
        if (firstLoad) {
          flyToCircuit(latestRef.current.selected, {
            immediate: Boolean(latestRef.current.embedMode),
          });
        }
      } else {
        flyHome(HOME_CENTER[0], false);
      }
      sync3dCircuitRef.current?.();
      drawCarsCanvas();
    };

    const handleMouseMove = (e) => {
      if (isCoarseMQ()) return;
      const hits = queryNearby(e.point, 10);
      const nearest = hits[0];

      latestRef.current.onHoverCircuit &&
        latestRef.current.onHoverCircuit(nearest ? nearest.id : null);
      map.getCanvas().style.cursor = nearest ? 'pointer' : '';

      if (nearest) {
        const c = latestRef.current.byId.get(nearest.id);
        if (c) {
          showTooltip(
            c,
            isCrowded(hits)
              ? hits.map((h) => latestRef.current.byId.get(h.id)).filter(Boolean)
              : null
          );
        }
      } else {
        hideTooltip();
      }
    };

    const handleMouseOut = () => {
      latestRef.current.onHoverCircuit && latestRef.current.onHoverCircuit(null);
      hideTooltip();
    };

    const handleClick = (e) => {
      const hits = queryNearby(e.point, isCoarseMQ() ? 18 : 10);
      if (!hits.length) return;
      latestRef.current.onInteract && latestRef.current.onInteract();

      if (isCrowded(hits)) {
        const clusterCircuits = hits.map((h) => latestRef.current.byId.get(h.id)).filter(Boolean);
        const bounds = new maplibregl.LngLatBounds();
        clusterCircuits.forEach((c) => bounds.extend([c.lon, c.lat]));
        const cam = cameraForBounds(bounds, 7.5);
        const targetZoom = Math.max(cam ? cam.zoom : 0, map.getZoom() + 1.5);
        map.flyTo({
          center: cam ? cam.center : bounds.getCenter(),
          zoom: targetZoom,
          padding: cam ? cam.padding : getMapPadding(),
          bearing: 0,
          pitch: 0,
        });
      } else {
        const c = latestRef.current.byId.get(hits[0].id);
        if (c && latestRef.current.onSelectCircuit) {
          latestRef.current.onSelectCircuit(c);
        }
      }
    };

    const handleMoveStart = (e) => {
      hideTooltip();
      if (e.originalEvent) {
        provisionalFrameRef.current = false;
        userMovedRef.current = true;
      }
    };

    const handleInteract = () => {
      latestRef.current.onInteract && latestRef.current.onInteract();
    };

    map.on('style.load', handleStyleLoad);
    map.on('render', drawCarsCanvas);
    map.on('resize', drawCarsCanvas);
    map.on('error', (e) => {
      console.warn('Map tile/render warning:', (e && e.error) || e);
    });
    map.on('mousemove', handleMouseMove);
    map.on('mouseout', handleMouseOut);
    map.on('click', handleClick);
    map.on('movestart', handleMoveStart);
    map.on('dragstart', handleInteract);
    map.on('wheel', handleInteract);
    map.on('touchstart', handleInteract);

    return () => {
      hideTooltip();
      if (carsCanvasRef.current) {
        carsCanvasRef.current.remove();
        carsCanvasRef.current = null;
      }
      map.remove();
      mapRef.current = null;
      mapLoadedRef.current = false;
    };
  }, []);

  // Sync circuit points when data arrives
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.getSource('f1-points')) return;
    map.getSource('f1-points').setData(circuits.length ? circuitsToGeoJSON(circuits) : EMPTY_FC);
    if (latestRef.current.selected) {
      map.setFeatureState(
        { source: 'f1-points', id: latestRef.current.selected.id },
        { selected: true }
      );
    }
    applyCityLabelFilter();
  }, [circuits]);

  // Sync outlines & re-frame if provisional
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.getSource('f1-outlines')) return;
    map.getSource('f1-outlines').setData(outlines || EMPTY_FC);
    if (selected && provisionalFrameRef.current && mapLoadedRef.current) {
      flyToCircuit(selected);
    }
  }, [outlines, selected]);

  const sync3dCircuitRef = useRef(null);
  sync3dCircuitRef.current = () => {
    const map = mapRef.current;
    if (!map || !threeCtrlRef.current) return;

    const {
      kmlTrack: kml,
      circuit3dActive: want3d,
      autoPitch3d: wantPitch,
      selected: sel,
      outlines: ol,
      speedTrack: st,
    } = latestRef.current;
    const outlineGeom =
      sel?.geometry ||
      (ol?.features || []).find((f) => f?.properties?.id === sel?.id)?.geometry ||
      null;
    const sourceData = kml || outlineGeom;
    const active = Boolean((want3d || kml) && sourceData);

    threeCtrlRef.current.rebuildTrack({
      isActive: active,
      trackInput: sourceData,
      speedTrack: st,
      kmlFeatures: kml,
    });

    if (map.getLayer('circuit-outlines')) {
      map.setPaintProperty(
        'circuit-outlines',
        'line-opacity',
        active ? ['interpolate', ['linear'], ['zoom'], 12, 0.85, 12.6, 0.04] : st ? 0.16 : 0.85
      );
    }
    if (map.getLayer('telemetry-speed-line')) {
      map.setPaintProperty('telemetry-speed-line', 'line-opacity', active ? 0 : 0.96);
    }
    if (map.getLayer('telemetry-speed-casing')) {
      map.setPaintProperty('telemetry-speed-casing', 'line-opacity', active ? 0 : 0.65);
    }

    if (wantPitch && !prevAutoPitchRef.current && mapLoadedRef.current) {
      const applyPitch = () => {
        if (
          latestRef.current.autoPitch3d &&
          !userMovedRef.current &&
          map.getZoom() >= 9.5 &&
          map.getPitch() < 25 &&
          !map.isMoving()
        ) {
          map.easeTo({ pitch: 52, bearing: -18, duration: 600 });
        }
      };
      if (map.isMoving() || map.getZoom() < 9.5) {
        map.once('moveend', applyPitch);
      } else {
        applyPitch();
      }
    } else if (
      !wantPitch &&
      prevAutoPitchRef.current &&
      mapLoadedRef.current &&
      !map.isMoving() &&
      map.getPitch() > 5
    ) {
      map.easeTo({ pitch: 0, bearing: 0, duration: 500 });
    }
    prev3dActiveRef.current = active;
    prevAutoPitchRef.current = Boolean(wantPitch);
  };

  // Sync speed-colored OpenF1 GPS trace
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.getSource('telemetry-speed')) return;
    map.getSource('telemetry-speed').setData(speedTrack || EMPTY_FC);
    sync3dCircuitRef.current?.();
  }, [speedTrack]);

  // Sync 3D circuit when Watch Full Race, Live, KML, or selected circuit changes
  useEffect(() => {
    sync3dCircuitRef.current?.();
  }, [circuit3dActive, autoPitch3d, kmlTrack, selected, outlines]);

  // Sync selected feature-state
  useEffect(() => {
    const map = mapRef.current;
    const nextId = selected ? selected.id : null;
    if (map && map.getSource('f1-points')) {
      if (prevSelectedRef.current && prevSelectedRef.current !== nextId) {
        map.setFeatureState(
          { source: 'f1-points', id: prevSelectedRef.current },
          { selected: false }
        );
      }
      if (nextId) {
        map.setFeatureState({ source: 'f1-points', id: nextId }, { selected: true });
      }
    }
    prevSelectedRef.current = nextId;
    if (!nextId) hideTooltip();
  }, [selected]);

  // Sync hovered feature-state
  useEffect(() => {
    const map = mapRef.current;
    if (map && map.getSource('f1-points')) {
      if (prevHoveredRef.current && prevHoveredRef.current !== hoveredId) {
        map.setFeatureState({ source: 'f1-points', id: prevHoveredRef.current }, { hover: false });
      }
      if (hoveredId) {
        map.setFeatureState({ source: 'f1-points', id: hoveredId }, { hover: true });
      }
    }
    prevHoveredRef.current = hoveredId;
  }, [hoveredId]);

  return (
    <>
      <div id="map" ref={containerRef} role="region" aria-label="Map of Formula 1 circuits" />
      <div id="map-error" className="map-error glass" role="alert" hidden={!mapError}>
        <WarningIcon />
        <p id="map-error-text">{mapError}</p>
      </div>
    </>
  );
});

export default GlobeMap;
