// ==============================
//  Apex Theme Tokens — Mirrors Web CSS Variables & Telemetry Aesthetics
// ==============================

export const COLORS = {
  bg: '#07090d',
  bgElev: '#0b0e13',
  panel: 'rgba(11, 14, 19, 0.92)',
  panelSolid: '#0f131a',
  panelSoft: 'rgba(255, 255, 255, 0.04)',
  line: 'rgba(255, 255, 255, 0.09)',
  lineStrong: 'rgba(255, 255, 255, 0.18)',
  fill: 'rgba(255, 255, 255, 0.06)',
  fillHover: 'rgba(255, 255, 255, 0.10)',
  text: '#f2f4f6',
  textSoft: '#c9d0d8',
  text2: '#a7b0ba',
  text3: '#8a94a0',
  text4: '#7c8591',
  accent: '#ccff00',
  accentSoft: 'rgba(204, 255, 0, 0.12)',
  accentLine: 'rgba(204, 255, 0, 0.38)',
  onAccent: '#0b0e13',
  green: '#00ffa3',
  greenSoft: 'rgba(0, 255, 163, 0.14)',
  red: '#ff4d4f',
  redSoft: 'rgba(255, 77, 79, 0.16)',
  amber: '#ffb020',
  amberSoft: 'rgba(255, 176, 32, 0.16)',
  purple: '#c084fc',
  purpleSoft: 'rgba(192, 132, 252, 0.16)',
  blue: '#38bdf8',
  blueSoft: 'rgba(56, 189, 248, 0.16)',
} as const;

export const COMPOUNDS: Record<string, { code: string; color: string; label: string }> = {
  SOFT: { code: 'S', color: '#ff4d4d', label: 'Soft' },
  MEDIUM: { code: 'M', color: '#f2c94c', label: 'Medium' },
  HARD: { code: 'H', color: '#e8eaf0', label: 'Hard' },
  INTERMEDIATE: { code: 'I', color: '#00ffa3', label: 'Inter' },
  WET: { code: 'W', color: '#38bdf8', label: 'Wet' },
};

export const TEAM_COLOR_MAP: Record<string, string> = {
  red_bull: '#3671C6',
  ferrari: '#E8002D',
  mclaren: '#FF8000',
  mercedes: '#27F4D2',
  aston_martin: '#229971',
  alpine: '#0093CC',
  williams: '#64C4FF',
  racing_bulls: '#6692FF',
  rb: '#6692FF',
  haas: '#B6BABD',
  kick_sauber: '#52E252',
  sauber: '#52E252',
  audi: '#D62828',
  cadillac: '#D4AF37',
};

export const SPACING = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
} as const;

export const RADIUS = {
  sm: 8,
  md: 12,
  lg: 16,
  pill: 999,
} as const;

export const TAB_BAR_STYLE = {
  backgroundColor: COLORS.bgElev,
  borderTopColor: COLORS.line,
  height: 62,
  paddingBottom: 8,
  paddingTop: 6,
} as const;
