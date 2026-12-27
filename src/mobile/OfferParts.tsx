import { Ionicons } from '@expo/vector-icons';
import React, { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { offerFacts } from './campusLife';
import { ItemStatus, itemNotices } from './categories';
import { IconName } from './components';
import { colors, type } from './theme';

type Tone = { icon: IconName; back: string; ink: string };
/** The same icon and colour in the menu of the plus button and on what is shared with it. */
export const tones = {
  market: { icon: 'bag-handle', back: '#FFE9E0', ink: '#BF3F0C' },
  study: { icon: 'book', back: '#DDF6EA', ink: '#0B7A52' },
  lost_found: { icon: 'key', back: '#FFF0C9', ink: '#8A5A00' },
} satisfies Record<string, Tone>;

const itemTiles: Record<ItemStatus, [icon: IconName, color: string]> = {
  lost: ['search', '#B4600A'], found: ['key', colors.primary], returned: ['checkmark', colors.success],
};

/** A coloured tile, as on the small card of an event, with the words beside it. */
function Head({ icon, color, children }: { icon: IconName; color: string; children: ReactNode }) {
  return <View style={s.head}>
    <View style={[s.tile, { backgroundColor: color }]}><Ionicons name={icon} size={22} color={colors.onPrimary} /></View>
    <View style={s.main}>{children}</View>
  </View>;
}

/** What is offered, and right below it the price and the condition, or the course. */
export function OfferHead({ item, lines }: { item: Parameters<typeof offerFacts>[0] & { title?: string }; lines?: number }) {
  const section = item.price_kurus ? 'market' : 'study';
  const [first, ...rest] = offerFacts(item);
  return <Head icon={tones[section].icon} color={tones[section].ink}>
    <Text style={type.small}>{section === 'market' ? 'Satılık' : 'Ders arkadaşı aranıyor'}</Text>
    {!!item.title && <Text style={s.title} numberOfLines={lines}>{item.title}</Text>}
    {first && <Text style={s.line}>{first[0]}: <Text style={s.value}>{first[1]}</Text>{rest.map(([, value]) => ' · ' + value)}</Text>}
  </Head>;
}

/** Stands above the words of a lost or found item, so it does not look like any other post. */
export function ItemNotice({ status, mine }: { status: ItemStatus; mine: boolean }) {
  const [icon, color] = itemTiles[status];
  const [title, note] = itemNotices[status];
  return <View style={s.notice}><Head icon={icon} color={color}>
    <Text style={s.title}>{title}</Text>
    {!mine && !!note && <Text style={type.small}>{note}</Text>}
  </Head></View>;
}

const s = StyleSheet.create({
  main: { flex: 1 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  tile: { width: 48, height: 48, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  title: { ...type.label, fontSize: 16, lineHeight: 21, fontWeight: '700', letterSpacing: -0.2 },
  line: { ...type.small, fontSize: 14, lineHeight: 20 },
  value: { fontWeight: '700', color: colors.ink },
  notice: { marginTop: 8, marginBottom: 4 },
});
