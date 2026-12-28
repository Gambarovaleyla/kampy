import React, { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { api, ClubGroup, errorMessage, GroupPage, GroupPerson } from './api';
import { groupRole } from './campusLife';
import { ErrorMessage, ListRow } from './components';
import { Photo, PhotoPicker } from './Photos';
import { Pages, Sheet } from './ProfileLists';
import { colors, type } from './theme';

/** Who is in the group of a club, with the managers marked. They and the club can change its photo. */
export function GroupInfo({ club, me, members, close, onClub, onProfile, changed }: {
  club: ClubGroup; me: string; /** What the chat already knows. */ members?: number; close: () => void;
  onClub: () => void; onProfile: (id: string) => void; changed: (group: GroupPage['group']) => void;
}) {
  const [group, setGroup] = useState<GroupPage['group']>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const count = group?.members ?? members;

  function show(next: GroupPage['group']) {
    setGroup(next);
    changed(next);
  }
  async function save(photo: string | null) {
    if (saving) return;
    setSaving(true);
    setError(null);
    try { show((await api.editGroup(club.id, photo)).group); }
    catch (e) { setError(errorMessage(e, 'Grup fotoğrafı kaydedilemedi.')); }
    finally { setSaving(false); }
  }

  const name = group?.name ?? club.name;
  const image = group ? group.image_key : club.image_key;
  return <Sheet title="Grup bilgisi" close={close}>
    <Pages<GroupPerson> empty="Grupta kimse görünmüyor." fetchPage={async before => {
      const page = await api.groupInfo(club.id, before);
      show(page.group);
      return { rows: page.people, has_more: page.has_more };
    }} header={<View>
      <View style={s.head}>
        {group?.can_edit ? <PhotoPicker slot="avatar" title="Grup fotoğrafı" style={s.photo} imageKey={group.photo_key} fallback={image} name={name} disabled={saving} onChange={photo => void save(photo)} />
          : <Photo zoom name={name} imageKey={image} size={94} />}
        <Text style={[type.heading, s.center]} accessibilityRole="header">{name}</Text>
        <Text style={type.small}>{count === undefined ? 'Kulüp grubu' : 'Kulüp grubu · ' + count + ' kişi'}</Text>
        {saving && <ActivityIndicator color={colors.primary} />}
        <ErrorMessage message={error} />
      </View>
      <ListRow icon="people-outline" title="Kulüp sayfası" onPress={onClub} />
      <Text style={s.section} accessibilityRole="header">Üyeler</Text>
    </View>} render={person => {
      const role = groupRole(person.role);
      return <Pressable accessibilityRole="button" accessibilityLabel={[person.display_name, role, 'profili'].filter(Boolean).join(', ')}
        onPress={() => onProfile(person.id)} style={({ pressed }) => [s.person, pressed && s.pressed]}>
        <Photo name={person.display_name} imageKey={person.avatar_key} />
        <View style={s.main}>
          <Text style={type.label} numberOfLines={1}>{person.id === me ? 'Sen' : person.display_name}</Text>
          {!!person.username && <Text style={type.small} numberOfLines={1}>@{person.username}</Text>}
        </View>
        {!!role && <Text style={type.small}>{role}</Text>}
      </Pressable>;
    }} />
  </Sheet>;
}

const s = StyleSheet.create({
  head: { alignItems: 'center', gap: 6, paddingHorizontal: 18, paddingTop: 14, paddingBottom: 12 },
  photo: { marginTop: 0, marginLeft: 0 },
  center: { textAlign: 'center' },
  section: { ...type.overline, paddingHorizontal: 18, paddingTop: 16, paddingBottom: 6 },
  person: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 18, paddingVertical: 10, minHeight: 62 },
  pressed: { backgroundColor: colors.tint },
  main: { flex: 1 },
});
