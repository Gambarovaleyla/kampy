import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Keyboard, Pressable, StyleSheet, Text, View } from 'react-native';
import { MenuModal, MenuPanel } from './BottomSheet';
import { ChoiceRow } from './CategoryControls';
import { colors, type } from './theme';

/** The two choices themselves. */
export function ClubAudienceOptions({ membersOnly, onChange }: { membersOnly: boolean; onChange: (membersOnly: boolean) => void }) {
  return <>
    <ChoiceRow icon="earth-outline" label="Herkes" note="Kampüsteki herkes görür." selected={!membersOnly} onPress={() => onChange(false)} />
    <ChoiceRow icon="lock-closed-outline" label="Sadece kulüp üyeleri" note="Yalnızca onayladığın üyeler ve ekibin görür." selected={membersOnly} onPress={() => onChange(true)} />
  </>;
}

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
      <ClubAudienceOptions membersOnly={membersOnly} onChange={pick} />
    </MenuPanel></MenuModal>}
    <Pressable accessibilityRole="button" accessibilityLabel={'Kimler görsün: ' + label} disabled={disabled} onPress={() => { Keyboard.dismiss(); setOpen(true); }}
      style={({ pressed }) => [s.row, pressed && s.pressed]}>
      <Ionicons name={icon} size={22} color={colors.slate} />
      <View style={s.main}>
        <Text style={s.label}>Kimler görsün?</Text>
        <Text style={type.small}>{label}</Text>
      </View>
      <Ionicons name="chevron-forward" size={17} color={colors.subtle} />
    </Pressable>
  </>;
}

const s = StyleSheet.create({
  pressed: { opacity: 0.55 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 58, paddingHorizontal: 16 },
  label: { ...type.body, fontWeight: '500', color: colors.ink },
  main: { flex: 1, paddingVertical: 8 },
});
