import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Keyboard, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Post } from './api';
import { MenuModal, MenuPanel } from './BottomSheet';
import { categories, Category, categoryKeys, categoryLabel, itemLabels, ItemStatus, QuestionState } from './categories';
import { IconName } from './components';
import { colors, type } from './theme';

export function ChoiceRow({ icon, label, note, selected = false, more = false, onPress }: {
  icon: IconName; label: string; note?: string; selected?: boolean; /** Leads to a second question. */ more?: boolean; onPress: () => void;
}) {
  return <Pressable accessibilityRole="radio" accessibilityState={{ checked: selected }} accessibilityLabel={label} onPress={onPress}
    style={({ pressed }) => [s.row, pressed && s.pressed]}>
    <Ionicons name={icon} size={21} color={colors.muted} />
    <View style={s.main}>
      <Text style={[s.rowText, selected && s.strong]}>{label}</Text>
      {note && <Text style={type.small}>{note}</Text>}
    </View>
    {selected ? <Ionicons name="checkmark" size={21} color={colors.primary} />
      : more && <Ionicons name="chevron-forward" size={17} color={colors.subtle} />}
  </Pressable>;
}

export type CategoryRow = { key: string; icon: IconName; label: string; selected?: boolean; onPress: () => void };

/** One line that opens downwards and shows every category at once. The feed and the events share it. */
export function CategoryPicker({ chosen, rows }: { chosen?: string; rows: CategoryRow[] }) {
  const [open, setOpen] = useState(false);
  const { width, fontScale } = useWindowDimensions();
  return <>
    <Pressable accessibilityRole="button" accessibilityLabel={'Kategori seç' + (chosen ? ', ' + chosen : '')} accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)}
      style={({ pressed }) => [s.opener, pressed && s.faded]}>
      <Ionicons name="grid-outline" size={22} color={colors.slate} />
      <View style={s.main}>
        <Text style={[s.rowText, s.strong]}>Kategori seç</Text>
        {!!chosen && <Text style={type.small}>{chosen}</Text>}
      </View>
      <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={20} color={colors.muted} />
    </Pressable>
    {open && <View style={s.grid}>{rows.map(({ key, ...row }) => <View key={key} style={width / fontScale < 400 ? s.full : s.half}><ChoiceRow {...row} /></View>)}</View>}
  </>;
}

const itemRows: [ItemStatus, IconName, string?][] = [
  ['lost', 'search-outline'], ['found', 'hand-left-outline', 'Ayırt edici bir özelliği yazma, sahibine sor.'], ['returned', 'checkmark-circle-outline'],
];

/** All categories in one list. A lost item is only chosen together with its status. */
export function CategorySheet({ filter = false, places = [], returned = false, value, status, onChange, close }: {
  /** Chooses what the feed shows, where no category means every post. */
  filter?: boolean;
  /** What else the feed can be limited to, among the categories of the filter. */
  places?: CategoryRow[];
  /** Only an item that was posted before can be back. */
  returned?: boolean;
  value?: Category; status?: ItemStatus | null; onChange: (value?: Category, status?: ItemStatus) => void; close: () => void;
}) {
  const [item, setItem] = useState(false);
  function choose(next?: Category, state?: ItemStatus) {
    onChange(next, state);
    close();
  }
  const place = places.find(row => row.selected);
  return <MenuModal close={close}>
    {item ? <MenuPanel key="item" title="Eşyayı kaybettin mi, buldun mu?" close={close}>
      {itemRows.filter(([key]) => returned || key !== 'returned').map(([key, icon, note]) => <ChoiceRow key={key} icon={icon} label={itemLabels[key]} note={note}
        selected={value === 'lost_found' && status === key} onPress={() => choose('lost_found', key)} />)}
    </MenuPanel> : <MenuPanel key="list" title={filter ? 'Filtrele' : 'Gönderin ne hakkında?'} close={close}>
      {filter ? <>
        <CategoryPicker chosen={place?.label ?? (value && categories[value][0])} rows={[...places,
          ...categoryKeys.map(key => ({ key, icon: categories[key][1], label: categories[key][0], selected: value === key, onPress: () => choose(key) }))]} />
        <View style={s.split} />
        <ChoiceRow icon="albums-outline" label="Tümü" selected={!value && !place} onPress={() => choose()} />
      </> : categoryKeys.map(key => {
        const asks = key === 'lost_found';
        return <ChoiceRow key={key} icon={categories[key][1]} label={categories[key][0]} selected={value === key} more={asks}
          onPress={() => asks ? setItem(true) : choose(key)} />;
      })}
    </MenuPanel>}
  </MenuModal>;
}

/** The category of a post that is being written or edited: one line that opens the list. */
export function CategoryButton({ value, status, returned, inline = false, disabled = false, onChange }: {
  value?: Category; status?: ItemStatus | null; returned?: boolean; /** Behind the name of the writer. */ inline?: boolean; disabled?: boolean; onChange: (value?: Category, status?: ItemStatus) => void;
}) {
  const [open, setOpen] = useState(false);
  const chosen = value && value !== 'general' ? categories[value] : undefined;
  const text = chosen ? chosen[0] + (value === 'lost_found' && status ? ' · ' + itemLabels[status] : '') : 'Kategori ekle';
  return <>
    {open && <CategorySheet value={value ?? 'general'} status={status} returned={returned} onChange={onChange} close={() => setOpen(false)} />}
    <Pressable accessibilityRole="button" accessibilityLabel={chosen ? 'Kategori: ' + text : text} accessibilityState={{ disabled }} disabled={disabled}
      onPress={() => { Keyboard.dismiss(); setOpen(true); }} hitSlop={inline ? 10 : undefined} style={({ pressed }) => [s.button, inline && s.inline, (pressed || disabled) && s.faded]}>
      {inline ? <>
        <Ionicons name="chevron-forward" size={13} color={colors.subtle} />
        <Text style={[s.inlineText, !!chosen && s.strong]} numberOfLines={1}>{text}</Text>
      </> : <>
        <Ionicons name={chosen ? chosen[1] : 'pricetag-outline'} size={16} color={colors.primary} />
        <Text style={s.link}>{text}</Text>
      </>}
    </Pressable>
  </>;
}

const states: [QuestionState | undefined, string][] = [[undefined, 'Tümü'], ['open', 'Cevap bekleyen'], ['solved', 'Çözülmüş']];

/** Says which posts the feed is limited to. Nothing is shown while it is not. */
export function FilterBar({ value, section, state, onChange }: {
  value?: Category; /** Something else of the campus than posts, for example the events. */ section?: { label: string; icon: IconName }; state?: QuestionState; onChange: (value?: Category, state?: QuestionState) => void;
}) {
  const [name, icon] = section ? [section.label, section.icon] : value ? categories[value] : [];
  if (!name || !icon) return null;
  return <View style={s.bar}>
    <View style={s.barLine}>
      <Ionicons name={icon} size={18} color={colors.ink} />
      <Text style={[type.label, s.main]} numberOfLines={1}>{name}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="Bütün paylaşımları göster" hitSlop={{ top: 6, bottom: 6, left: 12, right: 12 }}
        onPress={() => onChange()} style={({ pressed }) => [s.clear, pressed && s.faded]}>
        <Text style={s.link}>Tümünü göster</Text>
      </Pressable>
    </View>
    {value === 'question' && <View style={s.segments} accessibilityRole="radiogroup" accessibilityLabel="Sorular">
      {states.map(([key, label]) => {
        const selected = state === key;
        return <Pressable key={label} accessibilityRole="radio" accessibilityState={{ checked: selected }} hitSlop={{ top: 5, bottom: 5 }}
          onPress={() => onChange('question', key)} style={[s.segment, selected && s.segmentOn]}>
          <Text style={[type.small, s.segmentText, selected && s.strong]} maxFontSizeMultiplier={1.2}>{label}</Text>
        </Pressable>;
      })}
    </View>}
  </View>;
}

export function CategoryLabel({ post }: { post: Post }) {
  const label = categoryLabel(post);
  if (!label) return null;
  const color = label.done ? colors.success : colors.muted;
  return <Text style={[s.label, { color }]} numberOfLines={1}>
    <Ionicons name={label.done ? 'checkmark-circle' : label.icon} size={13} color={color} /> {post.club ? 'Duyuru' : label.text}
  </Text>;
}

const s = StyleSheet.create({
  main: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 16, minHeight: 48, paddingHorizontal: 14, paddingVertical: 7, borderRadius: 12 },
  rowText: { ...type.label, fontSize: 16, lineHeight: 21, fontWeight: '500' },
  strong: { fontWeight: '700', color: colors.ink },
  opener: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 54, marginHorizontal: 6, paddingHorizontal: 14, borderRadius: 16, backgroundColor: colors.background },
  grid: { flexDirection: 'row', flexWrap: 'wrap', paddingTop: 6 },
  half: { width: '50%' },
  full: { width: '100%' },
  split: { height: 1, backgroundColor: colors.hairline, marginVertical: 6, marginHorizontal: 14 },
  pressed: { backgroundColor: colors.tint },
  faded: { opacity: 0.6 },
  button: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 7, minHeight: 44 },
  inline: { minHeight: 24, flexShrink: 1, gap: 5, alignSelf: 'center' },
  inlineText: { ...type.label, fontSize: 15, lineHeight: 21, fontWeight: '500', color: colors.subtle, flexShrink: 1 },
  link: { ...type.small, color: colors.primary, fontWeight: '600' },
  bar: { paddingHorizontal: 16, paddingBottom: 10, gap: 6 },
  barLine: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 40 },
  clear: { minHeight: 32, justifyContent: 'center' },
  segments: { flexDirection: 'row', padding: 3, borderRadius: 11, backgroundColor: colors.hairline },
  segment: { flex: 1, minHeight: 40, paddingVertical: 4, alignItems: 'center', justifyContent: 'center', borderRadius: 8 },
  segmentOn: { backgroundColor: colors.surface },
  segmentText: { fontWeight: '500', textAlign: 'center' },
  label: { ...type.small, fontWeight: '600' },
});
