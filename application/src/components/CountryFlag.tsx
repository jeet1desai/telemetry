// ==============================
//  Crisp Vector Country Flag & Constructor Mark Badges
// ==============================
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Polygon, Rect } from 'react-native-svg';
import { COLORS, RADIUS, TEAM_COLOR_MAP } from '../theme/tokens';

export function CountryFlag({ code, width = 22, height = 15 }: { code?: string; width?: number; height?: number }) {
  const cc = String(code || '').toUpperCase();

  const renderSvg = () => {
    switch (cc) {
      case 'IT':
        return (
          <>
            <Rect width="7" height="15" fill="#009246" />
            <Rect x="7" width="7" height="15" fill="#fff" />
            <Rect x="14" width="7" height="15" fill="#ce2b37" />
          </>
        );
      case 'FR':
        return (
          <>
            <Rect width="7" height="15" fill="#0055a4" />
            <Rect x="7" width="7" height="15" fill="#fff" />
            <Rect x="14" width="7" height="15" fill="#ef4135" />
          </>
        );
      case 'BE':
        return (
          <>
            <Rect width="7" height="15" fill="#18181b" />
            <Rect x="7" width="7" height="15" fill="#fddb27" />
            <Rect x="14" width="7" height="15" fill="#ef3340" />
          </>
        );
      case 'NL':
        return (
          <>
            <Rect width="21" height="5" fill="#ae1c28" />
            <Rect y="5" width="21" height="5" fill="#fff" />
            <Rect y="10" width="21" height="5" fill="#21468b" />
          </>
        );
      case 'AT':
        return (
          <>
            <Rect width="21" height="5" fill="#ed2939" />
            <Rect y="5" width="21" height="5" fill="#fff" />
            <Rect y="10" width="21" height="5" fill="#ed2939" />
          </>
        );
      case 'DE':
        return (
          <>
            <Rect width="21" height="5" fill="#111" />
            <Rect y="5" width="21" height="5" fill="#dd0000" />
            <Rect y="10" width="21" height="5" fill="#ffce00" />
          </>
        );
      case 'ES':
        return (
          <>
            <Rect width="21" height="15" fill="#aa151b" />
            <Rect y="3.8" width="21" height="7.4" fill="#f1bf00" />
          </>
        );
      case 'MC':
        return (
          <>
            <Rect width="21" height="7.5" fill="#ce1126" />
            <Rect y="7.5" width="21" height="7.5" fill="#fff" />
          </>
        );
      case 'JP':
        return (
          <>
            <Rect width="21" height="15" fill="#fff" />
            <Circle cx="10.5" cy="7.5" r="4" fill="#bc002d" />
          </>
        );
      case 'SG':
        return (
          <>
            <Rect width="21" height="7.5" fill="#ef3340" />
            <Rect y="7.5" width="21" height="7.5" fill="#fff" />
            <Circle cx="5.2" cy="3.8" r="2.2" fill="#fff" />
            <Circle cx="6.1" cy="3.8" r="1.9" fill="#ef3340" />
          </>
        );
      case 'CN':
        return (
          <>
            <Rect width="21" height="15" fill="#de2910" />
            <Polygon
              points="4.2,2.2 4.8,4 6.7,4 5.2,5.1 5.7,6.9 4.2,5.8 2.7,6.9 3.2,5.1 1.7,4 3.6,4"
              fill="#ffde00"
            />
          </>
        );
      case 'GB':
        return (
          <>
            <Rect width="21" height="15" fill="#012169" />
            <Rect x="8.8" width="3.4" height="15" fill="#fff" />
            <Rect y="5.8" width="21" height="3.4" fill="#fff" />
            <Rect x="9.5" width="2" height="15" fill="#c8102e" />
            <Rect y="6.5" width="21" height="2" fill="#c8102e" />
          </>
        );
      case 'US':
        return (
          <>
            <Rect width="21" height="15" fill="#b22234" />
            <Rect y="2.3" width="21" height="2" fill="#fff" />
            <Rect y="6.5" width="21" height="2" fill="#fff" />
            <Rect y="10.8" width="21" height="2" fill="#fff" />
            <Rect width="9.5" height="8" fill="#3c3b6e" />
          </>
        );
      case 'BR':
        return (
          <>
            <Rect width="21" height="15" fill="#009c3b" />
            <Polygon points="10.5,2 19,7.5 10.5,13 2,7.5" fill="#ffdf00" />
            <Circle cx="10.5" cy="7.5" r="3.2" fill="#002776" />
          </>
        );
      case 'AU':
        return (
          <>
            <Rect width="21" height="15" fill="#00008b" />
            <Rect width="9" height="7" fill="#012169" />
            <Rect x="3.8" width="1.5" height="7" fill="#fff" />
            <Rect y="2.8" width="9" height="1.5" fill="#fff" />
            <Circle cx="15.5" cy="9.5" r="1.4" fill="#fff" />
          </>
        );
      case 'CA':
        return (
          <>
            <Rect width="5.5" height="15" fill="#ff0000" />
            <Rect x="5.5" width="10" height="15" fill="#fff" />
            <Rect x="15.5" width="5.5" height="15" fill="#ff0000" />
            <Polygon points="10.5,4 12,7 14,7 11.8,9 12.5,11 10.5,9.5 8.5,11 9.2,9 7,7 9,7" fill="#ff0000" />
          </>
        );
      default:
        return null;
    }
  };

  const inner = renderSvg();
  if (!inner) {
    return (
      <View style={[styles.ccBadge, { minWidth: width, height }]}>
        <Text style={styles.ccText}>{cc || 'F1'}</Text>
      </View>
    );
  }

  return (
    <View style={[styles.flagWrap, { width, height }]}>
      <Svg width={width} height={height} viewBox="0 0 21 15">
        {inner}
      </Svg>
    </View>
  );
}

export function ConstructorMark({
  constructorId,
  constructorName,
  teamColor,
}: {
  constructorId?: string;
  constructorName?: string;
  teamColor?: string;
}) {
  const cid = String(constructorId || '').toLowerCase();
  const color = teamColor || TEAM_COLOR_MAP[cid] || COLORS.accent;
  const monogram = String(constructorName || cid || 'F1')
    .replace(/[^a-zA-Z]/g, '')
    .slice(0, 2)
    .toUpperCase();

  return (
    <View style={[styles.teamMark, { borderColor: color, backgroundColor: `${color}22` }]}>
      <Text style={[styles.teamMarkText, { color }]}>{monogram || 'F1'}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  flagWrap: {
    borderRadius: 3,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
  },
  ccBadge: {
    paddingHorizontal: 5,
    borderRadius: 4,
    backgroundColor: COLORS.fill,
    borderWidth: 1,
    borderColor: COLORS.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ccText: {
    color: COLORS.textSoft,
    fontSize: 10,
    fontWeight: '700',
  },
  teamMark: {
    width: 24,
    height: 20,
    borderRadius: RADIUS.sm - 2,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  teamMarkText: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
});
