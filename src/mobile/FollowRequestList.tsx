import React from 'react';
import { StyleSheet, Text } from 'react-native';
import { api, Person } from './api';
import { PersonRow } from './Explore';
import { followPerson, withPendingFollow } from './postStore';
import { Pages, Sheet } from './ProfileLists';
import { spacing, type } from './theme';
import { PostEvent, withFollow } from './timeline';

type Follower = Person & { following: boolean };

/** Nobody has to wait for an answer here: these people follow the reader already, and the button follows them back. */
export function FollowRequestList({ me, close, onProfile }: { me: string; close: () => void; onProfile: (id: string) => void }) {
  return <Sheet title="Takip istekleri" close={close}>
    <Pages<Follower> empty="Takip etmediğin yeni takipçin yok." apply={changed}
      header={<Text style={[type.small, s.note]}>Seni takip eden ama senin henüz takip etmediğin kişiler.</Text>}
      fetchPage={async before => {
        const page = await api.waitingFollowers(me, before);
        return { rows: page.people.map(withPendingFollow), has_more: page.has_more, cursor: page.next_cursor };
      }}
      render={person => <PersonRow person={person} invite="Sen de takip et" onOpen={() => onProfile(person.id)} onFollow={() => followPerson(person)} />} />
  </Sheet>;
}

/** Whoever is followed back stays until the list is opened again, so that a slip of the finger can be undone. */
const changed = (rows: Follower[], event: PostEvent) => event.type === 'follow' ? rows.map(row => row.id === event.id ? withFollow(row, event.following) : row) : rows;

const s = StyleSheet.create({ note: { paddingHorizontal: spacing.lg, paddingBottom: spacing.sm } });
