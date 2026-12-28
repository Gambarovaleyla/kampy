import type { ReportAction, ReportedItem, ReportKind } from './api';

/** `what` stands in "… kaldır" and in "Bu … neden şikâyet ediyorsun?". */
export const reportKinds: Record<ReportKind, { label: string; what: string }> = {
  user: { label: 'Hesap', what: 'hesabı' },
  post: { label: 'Gönderi', what: 'gönderiyi' },
  comment: { label: 'Yorum', what: 'yorumu' },
  message: { label: 'Mesaj', what: 'mesajı' },
  activity: { label: 'Etkinlik', what: 'etkinliği' },
  listing: { label: 'İlan', what: 'ilanı' },
  club: { label: 'Kulüp', what: 'kulübü' },
};

/** What the desk can still do about a report. An account itself is suspended, everything else is taken down. */
export function deskActions(item: Pick<ReportedItem, 'type' | 'status' | 'gone' | 'owner'>, me: string): ReportAction[] {
  const actions: ReportAction[] = [];
  const open = item.status === 'pending' || item.status === 'reviewing';
  if (item.type !== 'user' && !item.gone) actions.push('remove');
  if (item.owner?.suspended) actions.push('restore');
  else if (item.owner && !item.owner.club && item.owner.id !== me) actions.push('suspend');
  if (open) actions.push('dismiss');
  return actions;
}

export function deskStatus(item: Pick<ReportedItem, 'type' | 'status' | 'total'>): string {
  return reportKinds[item.type].label + ' · ' + item.total + ' şikâyet'
    + (item.status === 'resolved' ? ' · İşlem yapıldı' : item.status === 'dismissed' ? ' · Sorun görülmedi' : '');
}
