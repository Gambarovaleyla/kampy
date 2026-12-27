import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Keyboard, Pressable, StyleSheet, Text } from 'react-native';
import { MenuModal, MenuPanel } from './BottomSheet';
import { ChoiceRow } from './CategoryControls';
import { colors, type } from './theme';

/** Who sees what a club shares. Students have no such choice, so only the forms of a club show it. */
export function ClubAudience({ membersOnly, disabled, onChange }: {
  membersOnly: boolean; disabled: boolean; onChange: (membersOnly: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  const icon = membersOnly ? 'lock-closed-outline' : 'earth-outline';
  const label = membersOnly ? 'Sadece kulüp üyeleri' : 'Herkes';
  const pick = (value: boolean) => { onChange(value); setOpen(false); };
  return <>
    {open && <MenuModal close={() => setOpen(false)}><MenuPanel title="Kimler görsün?" close={() => setOpen(false)}>
      <ChoiceRow icon="earth-outline" label="Herkes" note="Kampüsteki herkes görür." selected={!membersOnly} onPress={() => pick(false)} />
      <ChoiceRow icon="lock-closed-outline" label="Sadece kulüp üyeleri" note="Yalnızca onayladığın üyeler ve ekibin görür." selected={membersOnly} onPress={() => pick(true)} />
    </MenuPanel></MenuModal>}
    <Pressable accessibilityRole="button" accessibilityLabel={'Kimler görsün: ' + label} disabled={disabled} onPress={() => { Keyboard.dismiss(); setOpen(true); }}
      style={({ pressed }) => [s.row, pressed && s.pressed]}>
      <Ionicons name={icon} size={22} color={colors.slate} />
      <Text style={s.label}>Kimler görsün?</Text>
      <Text style={s.value} numberOfLines={1}>{label}</Text>
      <Ionicons name="chevron-forward" size={17} color={colors.subtle} />
    </Pressable>
  </>;
}

const s = StyleSheet.create({
  pressed: { opacity: 0.55 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 58, paddingHorizontal: 16 },
  label: { ...type.body, fontWeight: '500', color: colors.ink },
  value: { ...type.body, flex: 1, textAlign: 'right', color: colors.muted },
});
