import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { accountNote, MAX_ACCOUNTS } from './accounts';
import { deviceAccounts } from './api';
import { MenuModal, MenuPanel } from './BottomSheet';
import { Photo } from './Photos';
import { colors, type } from './theme';

/** The accounts on this phone. Tapping the open one only closes the list. */
export function AccountSwitcher({ close, onSwitch, onAdd }: { close: () => void; onSwitch: (id: string) => void; onAdd: () => void }) {
  const { open, list } = deviceAccounts();
  const full = list.length >= MAX_ACCOUNTS;
  return <MenuModal close={close}>
    <MenuPanel title="Hesaplar" close={close}>
      {list.map(account => {
        const checked = account.slot === open;
        return <Pressable key={account.slot} accessibilityRole="radio" accessibilityState={{ checked }}
          accessibilityLabel={`${account.display_name}, ${accountNote(account)}`}
          onPress={() => { close(); if (!checked) onSwitch(account.id); }} style={({ pressed }) => [s.row, pressed && s.pressed]}>
          <Photo name={account.display_name} imageKey={account.avatar_key} size={44} />
          <View style={s.main}>
            <Text style={s.name} numberOfLines={1}>{account.display_name}</Text>
            <Text style={type.small} numberOfLines={1}>{accountNote(account)}</Text>
          </View>
          {checked && <Ionicons name="checkmark-circle" size={24} color={colors.navy} />}
        </Pressable>;
      })}
      <Pressable accessibilityRole="button" accessibilityState={{ disabled: full }} disabled={full} onPress={() => { close(); onAdd(); }}
        style={({ pressed }) => [s.row, pressed && s.pressed]}>
        <View style={s.add}><Ionicons name="add" size={24} color={full ? colors.subtle : colors.navy} /></View>
        <View style={s.main}>
          <Text style={[s.name, full && { color: colors.subtle }]}>Hesap ekle</Text>
          <Text style={type.small}>{full ? `Bir telefonda en fazla ${MAX_ACCOUNTS} hesap açık kalabilir.` : 'Giriş yap veya yeni hesap aç.'}</Text>
        </View>
      </Pressable>
    </MenuPanel>
  </MenuModal>;
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 60, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 12 },
  pressed: { backgroundColor: colors.tint },
  main: { flex: 1 },
  add: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background },
  name: { ...type.label, fontSize: 16, lineHeight: 21 },
});
