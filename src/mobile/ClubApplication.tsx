import { Ionicons } from '@expo/vector-icons';
import React, { ReactNode } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { ClubDraft } from './api';
import { Button, IconName, TextField } from './components';
import { Sheet } from './ProfileLists';
import { colors, type } from './theme';

/** What a club tells about itself, when it signs up and while it waits. */
export function ClubFields({ value, onChange, disabled, afterName }: {
  value: ClubDraft; onChange: (change: Partial<ClubDraft>) => void; disabled: boolean; afterName?: ReactNode;
}) {
  return <View style={s.fields}>
    <TextField label="Kulüp adı" icon="people-outline" value={value.name} onChangeText={name => onChange({ name })} maxLength={80} editable={!disabled}
      placeholder="Örneğin Fotoğrafçılık Kulübü" hint="Onaydan sonra uygulamadan değiştirilemez." />
    {afterName}
    <TextField label="Tanıtım" value={value.description} onChangeText={description => onChange({ description })} maxLength={1000} editable={!disabled} multiline style={s.text}
      placeholder="Neler yapıyorsunuz, kimler katılabilir?" />
    <TextField label="Kulübü nereden doğrulayabiliriz?" value={value.note} onChangeText={note => onChange({ note })} maxLength={500} editable={!disabled} multiline style={s.short}
      placeholder="Danışman hocanın adı, okulun kulüp sayfası veya sosyal medya hesabı" hint="Bunu yalnızca Kampy ekibi görür." />
  </View>;
}

const steps: [IconName, string, string][] = [
  ['person-add-outline', 'Kulüp olarak kaydol', 'Profilinde üstteki adına, ardından “Hesap ekle”ye dokun. Kaydol ekranında Kulüp’ü seç ve kulübün kendi e-postasını kullan.'],
  ['checkmark-circle-outline', 'Onayı bekle', 'Kulübü doğruladıktan sonra sonucu o adrese yazarız.'],
  ['people-outline', 'Ekibini ekle', 'Sen ve arkadaşların kendi hesabınızla kulüp adına paylaşım yapabilirsiniz.'],
];

/** Shown to a student who wants a club page: clubs sign up for themselves. */
export function ClubInvite({ close }: { close: () => void }) {
  return <Sheet title="Kulüp aç" close={close}>
    <ScrollView contentContainerStyle={s.page}>
      <Text style={type.bodyMuted}>Her kulübün kendi hesabı olur. Böylece yönetim değişince sayfa kulüpte kalır.</Text>
      {steps.map(([icon, title, text]) => <View key={title} style={s.step}>
        <Ionicons name={icon} size={26} color={colors.navy} />
        <View style={s.flex}><Text style={type.label}>{title}</Text><Text style={type.bodyMuted}>{text}</Text></View>
      </View>)}
      <Button label="Anladım" onPress={close} />
    </ScrollView>
  </Sheet>;
}

const s = StyleSheet.create({
  page: { padding: 18, gap: 16, width: '100%', maxWidth: 680, alignSelf: 'center' },
  fields: { gap: 18 },
  flex: { flex: 1, gap: 2 },
  step: { flexDirection: 'row', gap: 14 },
  text: { minHeight: 110 },
  short: { minHeight: 80 },
});
