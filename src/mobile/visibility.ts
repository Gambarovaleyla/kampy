import type { Audience, Visibility } from './api';
import type { IconName } from './components';

export const visibilityKeys = ['everyone', 'followers', 'me'] as const satisfies readonly Visibility[];

/** `mark` stands on a post that not everyone sees. */
export const visibilities: Record<Visibility, { icon: IconName; label: string; note: string; summary: string; mark?: string }> = {
  everyone: { icon: 'earth-outline', label: 'Herkes', note: 'Kampüsündeki herkes görür.', summary: 'Herkes görür' },
  followers: { icon: 'people-outline', label: 'Sadece takipçilerim', note: 'Yalnızca seni takip edenler görür.', summary: 'Takipçilerin görür', mark: 'Takipçilere özel' },
  me: { icon: 'lock-closed-outline', label: 'Kimse', note: 'Yalnızca sen görürsün, profilinde durur.', summary: 'Yalnızca sen görürsün', mark: 'Yalnızca sen' },
};

export const commentSummaries: Record<Audience, string> = {
  everyone: 'Herkes yorum yapabilir', followers: 'Takipçilerin yorum yapabilir', following: 'Takip ettiklerin yorum yapabilir',
  mentioned: 'Etiketlediklerin yorum yapabilir', closed: 'Yorumlar kapalı',
};

/** Who may comment on an announcement. The other choices are about the followers of one student. */
export const clubAudiences = ['everyone', 'closed'] as const satisfies readonly Audience[];

/** One line about the choices for the announcement of a club. */
export function announcementSummary(membersOnly?: boolean, audience?: Audience) {
  return [membersOnly ? 'Sadece kulüp üyeleri görür' : 'Herkes görür', audience && audience !== 'everyone' && commentSummaries[audience]].filter(Boolean).join(' · ');
}

/** One line about the choices for a new post. The comments are only named when fewer people may write than see it. */
export function optionsSummary(visible?: Visibility, audience?: Audience) {
  const limited = audience && visible !== 'me' && (!visible || audience !== 'everyone');
  return [visible && visibilities[visible].summary, limited && commentSummaries[audience]].filter(Boolean).join(' · ');
}
