import React from 'react';
import { StyleSheet } from 'react-native';
import Svg, { Circle, Defs, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { colors } from './theme';

function Cypress({ x, y, scale = 1, shade = colors.slate }: { x: number; y: number; scale?: number; shade?: string }) {
  return <G transform={'translate(' + x + ' ' + y + ') scale(' + scale + ')'}>
    <Path d="M-1 0v-8C-14-10-5-52 0-57 5-52 14-10 1-8V0Z" fill={shade} />
    <Path d="M0-57C4-32-8-23 1-8 14-10 5-52 0-57" fill={colors.navy} opacity={0.4} />
  </G>;
}

function Arcade({ x, count }: { x: number; count: number }) {
  return <G x={x} y={125}>
    <Rect width={count * 12} height={39} fill="#F7FBFF" />
    <Rect y={4} width={count * 12} height={3} fill={colors.border} />
    {Array.from({ length: count }, (_, i) => <G key={i} x={12 * i}>
      <Path fill={colors.blue} d="M2 39V24a4 4 0 0 1 8 0v15Z" />
      <Path fill={colors.navy} d="M3 39V25a3 3 0 0 1 6 0v14Z" />
      <Rect x={4} y={9} width={4} height={6} fill={colors.sky} />
    </G>)}
    <Path d={'M-3 3L6 -6H' + (count * 12 - 7) + 'l10 9Z'} fill={colors.slate} />
  </G>;
}

/** A shared waterfront panorama, drawn at the same aspect ratio as a member's cover. */
export const CampusArt = React.memo(function CampusArt() {
  return <Svg width="100%" height="100%" style={StyleSheet.absoluteFill} viewBox="0 0 400 225"
    preserveAspectRatio="xMidYMax slice" accessible={false}>
    <Defs>
      <LinearGradient id="dawn" x1="0%" y1="0%" x2="0%" y2="100%">
        <Stop offset="0" stopColor={colors.border} />
        {/* Without the zero in front the library reads 0, and the sky loses its colour. */}
        <Stop offset="0.66" stopColor="#F7FCFF" />
      </LinearGradient>
      <LinearGradient id="water" x1="0%" y1="0%" x2="0%" y2="100%">
        <Stop offset="0" stopColor="#88BFF2" />
        <Stop offset="1" stopColor="#286DCC" />
      </LinearGradient>
    </Defs>
    <Rect width={400} height={225} fill="url(#dawn)" />
    <Circle cx={211} cy={105} r={34} fill="#FFF9E7" />
    <Circle cx={211} cy={105} r={29} fill="#FFE09B" />
    <Path fill="#fff" opacity=".9" d="M-10 91h132c-9-7-25-4-31-7-7-4-12-12-25-10-17 1-16 14-32 12-17-2-31 1-44 5ZM316 84h105V68c-30 7-29-9-48-5-17 4-15 16-34 14-11-1-18 1-23 7Z" />
    <Path fill={colors.lightBlue} opacity=".6" d="M0 106Q35 96 67 111T136 113Q155 99 189 114L248 137L360 101L400 91V172H0Z" />
    <Path fill={colors.sky} d="M0 120Q40 103 89 135Q130 148 160 136Q210 106 253 127L400 102V172H0Z" />
    <G stroke={colors.slate} strokeWidth={1.7} strokeLinecap="round" fill="none">
      <Path d="M126 81q6-1 9 4 0-6 7-9M153 66q6 0 8 3 2-6 8-6M103 65q4-1 7 3 1-5 6-6" />
    </G>
    <G fill={colors.blue}>
      <Path d="M0 143h32v-10h6v10h9v-6h6v5h13v10h17v-5h16v-5h12v9h10v-5h10v-3h20v8h30v-12h11v-5h9v4h15v36H0Z" />
      <Path d="M0 144L226 154v3L0 148Z" />
    </G>
    <G stroke={colors.slate} fill="none">
      <Path strokeWidth={2.5} d="M65 159V103m6 56v-56m-6 8h6m-6 9h6m83 39v-36m4 36v-36m-4 6h4" />
      <Path d="M-5 136Q47 133 67 105 104 158 156 125q18 23 43 24" />
    </G>
    <Rect y={160} width={400} height={65} fill="url(#water)" />
    <Path stroke="#DFEFFF" strokeLinecap="round" opacity=".8" strokeWidth={1.6}
      d="M0 161H172m-92 6h56m-24 6h44m-96 9h35m26 4h25m-45 8h14m22-14h55m-43 12h43m-9 6h20" />
    <Path fill="#fff" d="M88 175h18l-4 3H91Zm9-1H88l9-15Zm2 0v-11l6 11Z" />
    <Path fill={colors.blue} d="M173 163Q181 134 197 145Q201 122 221 128L400 98v80Z" />
    <Cypress x={219} y={157} scale={1.1} />
    <Cypress x={231} y={158} scale={0.84} />
    <Arcade x={230} count={5} />
    <Arcade x={319} count={6} />
    <G>
      <Path fill="#F9FCFF" d="M286 167V85h32v82Z" />
      <Path fill="#ACCBE8" d="M309 87h9v80h-9Z" />
      <Path fill={colors.slate} d="M284 89l18-28 18 28ZM282 90h40v3h-40Zm0 24h40v4h-40Z" />
      <Path fill={colors.primary} d="M284 89l18-28 6 28Z" />
      <Path stroke={colors.navy} strokeWidth={1.4} d="M302 66V49" />
      <Path fill={colors.primary} d="M303 50q6-4 15 1-6 0-7 4l-8 2Z" />
      <Circle fill="#fff" cx={298} cy={104} r={8} stroke={colors.slate} strokeWidth={2} />
      <Path stroke={colors.slate} strokeWidth={1.6} d="M298 99v5l4 2" />
      <Path fill={colors.navy} d="M292 166v-17a6 6 0 0 1 12 0v17ZM292 135v-10h4v10Zm8 0v-10h4v10Z" />
      <Path fill={colors.slate} d="M311 134v-9h4v9Zm0 31v-18h4v18Z" />
    </G>
    <Cypress x={351} y={167} scale={1.35} />
    <Cypress x={366} y={168} scale={1.04} shade={colors.blue} />
    <Cypress x={385} y={170} scale={1.72} />
    <Path fill={colors.slate} d="M170 167q20-17 38-10 12-13 36 3 21-6 33 5l56-1q13-14 33-6l34-19v46Z" />
    <Path fill={colors.navy} d="M400 151Q368 149 336 171Q291 176 268 184L186 190L262 199L214 225H400Z" />
    <Path fill={colors.blue} d="M0 149Q28 146 49 177Q66 172 84 189L180 225H0Z" />
    <Cypress x={22} y={193} scale={1.75} />
    <Cypress x={44} y={193} scale={1.06} />
    <Path fill={colors.navy} d="M0 169Q38 171 52 195Q85 181 112 209L212 225H0Z" />
  </Svg>;
});
