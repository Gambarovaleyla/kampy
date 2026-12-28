import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, StyleSheet, Text, View } from 'react-native';
import { api, ApiError, ClubPage, ClubRole, errorMessage, Person } from './api';
import { roleLabels } from './campusLife';
import { Button, EmptyState, ErrorMessage } from './components';
import { Photo } from './Photos';
import { colors, type } from './theme';

type List = { people: (Person & { role?: ClubRole | null })[]; has_more: boolean };

export function ClubMembers({ club, status, changed }: {
  club: ClubPage; status: 'pending' | 'member'; changed: (club: ClubPage) => void;
}) {
  const pending = status === 'pending';
  const [list, setList] = useState<List>();
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState<string | null>(null);
  const request = useRef(0);

  async function load(older = false) {
    if (busy) return;
    const id = ++request.current;
    setBusy(older ? 'more' : 'refresh');
    setError(null);
    try {
      const page = await api.clubMembers(club.id, status, older ? list?.people.at(-1)?.id : undefined);
      if (request.current !== id) return;
      setList(older && list ? { ...page, people: [...list.people, ...page.people] } : page);
    } catch (e) {
      if (request.current === id) {
        if (e instanceof ApiError && [401, 403, 404].includes(e.status)) setList(undefined);
        setError(errorMessage(e, pending ? 'Başvurular yüklenemedi.' : 'Üyeler yüklenemedi.'));
      }
    } finally { if (request.current === id) setBusy(undefined); }
  }
  useEffect(() => {
    void load();
    return () => { request.current++; };
  }, [club.id, status]);

  async function answer(person: Person, accept: boolean) {
    if (busy) return;
    setBusy(person.id);
    setError(null);
    try {
      const next = await api.setClubMember(club.id, person.id, accept, pending);
      changed(next);
      setList(old => old && { ...old, people: old.people.filter(row => row.id !== person.id) });
    } catch (e) {
      setError(errorMessage(e, 'İşlem tamamlanamadı.'));
    } finally { setBusy(undefined); }
  }
  function remove(person: Person) {
    Alert.alert('Üyelikten çıkar?', person.display_name + ' üyelere özel paylaşımları ve sohbeti artık göremez.', [
      { text: 'Vazgeç', style: 'cancel' }, { text: 'Çıkar', style: 'destructive', onPress: () => void answer(person, false) },
    ]);
  }

  return <FlatList style={s.list} data={list?.people ?? []} keyExtractor={person => person.id}
    refreshing={!!list && busy === 'refresh'} onRefresh={() => void load()}
    ListHeaderComponent={<View style={s.heading}>
      <Text style={type.overline}>{club.name}</Text>
      {error && <><ErrorMessage message={error} />
        <Button label="Yenile" variant="secondary" onPress={() => void load()} /></>}
    </View>}
    ListEmptyComponent={error || list?.has_more ? undefined : !list ? <ActivityIndicator color={colors.primary} style={s.pad} />
      : pending ? <EmptyState icon="mail-open-outline" title="Bekleyen başvuru yok" description="Yeni üyelik başvurularını burada onaylayabilir veya reddedebilirsin." />
      : <EmptyState icon="people-outline" title="Henüz üye yok" description="Onayladığın öğrenciler burada listelenir." />}
    ListFooterComponent={list?.has_more ? <Button label="Daha fazla göster" variant="ghost" disabled={!!busy}
      loading={busy === 'more'} onPress={() => void load(true)} /> : undefined}
    renderItem={({ item }) => <View style={s.pad}>
      <View style={s.line}>
        <Photo name={item.display_name} imageKey={item.avatar_key} />
        <View style={s.main}>
          <Text style={type.label}>{item.display_name}</Text>
          {!!item.username && <Text style={type.small}>@{item.username}</Text>}
        </View>
        {/* The roles are changed under "Ekip". */}
        {!pending && item.role ? <Text style={type.small}>{roleLabels[item.role]}</Text> : !pending && <Button label="Çıkar" variant="danger" style={s.action} disabled={!!busy} loading={busy === item.id} onPress={() => remove(item)} />}
      </View>
      {pending && <View style={s.line}>
        <Button label="Reddet" variant="secondary" style={[s.main, s.action]} disabled={!!busy} onPress={() => void answer(item, false)} />
        <Button label="Onayla" style={[s.main, s.action]} disabled={!!busy} onPress={() => void answer(item, true)} />
      </View>}
      {pending && busy === item.id && <ActivityIndicator color={colors.primary} />}
    </View>} />;
}

const s = StyleSheet.create({
  list: { flex: 1, width: '100%', maxWidth: 680, alignSelf: 'center' },
  heading: { paddingHorizontal: 16, paddingVertical: 12, gap: 10, backgroundColor: colors.background },
  pad: { padding: 16, gap: 12, borderBottomWidth: 1, borderBottomColor: colors.hairline },
  line: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  main: { flex: 1 },
  action: { minHeight: 44, borderRadius: 14, paddingHorizontal: 14 },
});
