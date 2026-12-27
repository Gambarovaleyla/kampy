export type PhotoSlot = 'avatar' | 'cover' | 'post';

export const COVER_RATIO = 16 / 9;

export function photoLayout(slot: PhotoSlot, width: number, height: number) {
  if (width < 1 || height < 1) throw new Error('Geçersiz fotoğraf boyutu.');
  const aspect = slot === 'cover' ? COVER_RATIO : 1;
  const w = slot === 'post' ? width : Math.min(width, Math.floor(height * aspect));
  const h = slot === 'post' ? height : Math.max(1, Math.min(height, Math.floor(width / aspect)));
  const edge = slot === 'avatar' ? 512 : 1280;
  return {
    crop: { width: w, height: h, originX: Math.floor((width - w) / 2), originY: Math.floor((height - h) / 2) },
    resize: Math.max(w, h) <= edge ? null : w >= h ? { width: edge } : { height: edge },
  };
}

/** `pinnedRepost`: the row is the viewer's own pinned repost of this post, which can be unpinned here. */
/** `club` is set for an announcement: 'manage' when the viewer looks after the page of that club. */
export function postActions(own: boolean, archived: boolean, pinnedRepost = false, club?: 'manage' | 'other') {
  if (club && !archived) return own ? ['edit', 'comments', 'send', 'collect', 'share', 'copy', 'archive', 'delete'] as const
    : club === 'manage' ? ['send', 'collect', 'share', 'copy', 'report', 'delete'] as const : ['send', 'collect', 'share', 'copy', 'report'] as const;
  if (!own) return archived ? [] as const : pinnedRepost ? ['pin', 'send', 'collect', 'share', 'copy', 'report'] as const : ['send', 'collect', 'share', 'copy', 'report'] as const;
  return archived ? ['restore', 'edit', 'delete'] as const : ['edit', 'pin', 'comments', 'send', 'collect', 'share', 'copy', 'archive', 'delete'] as const;
}

export function deleteButtons(confirm: () => void) {
  return [
    { text: 'Vazgeç', style: 'cancel' as const },
    { text: 'Sil', style: 'destructive' as const, onPress: confirm },
  ];
}

/** Under an event nothing is pinned; its organizer can only remove a comment. */
export function commentActions(own: boolean, postOwner: boolean, question = false, event = false) {
  const actions: ('accept' | 'edit' | 'delete' | 'pin' | 'report')[] = [];
  if (postOwner && question) actions.push('accept');
  if (own) actions.push('edit');
  if (postOwner && !event) actions.push('pin');
  if (!own) actions.push('report');
  if (own || postOwner) actions.push('delete');
  return actions;
}

export function relativeTime(iso: string, now = Date.now()): string {
  const seconds = Math.max(0, (now - new Date(iso).getTime()) / 1000);
  if (seconds < 60) return 'şimdi';
  if (seconds < 3600) return `${Math.floor(seconds / 60)} dk`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)} sa`;
  if (seconds < 604800) return `${Math.floor(seconds / 86400)} gün`;
  return new Date(iso).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' });
}

/**
 * Where a profile tab opens. While the profile header is on screen all tabs move together. Once only the
 * tab bar is left, every tab keeps its own place and none scrolls the header back in.
 */
export function tabOffset(current: number, target: number, top: number) {
  return current < top ? current : Math.max(target, top);
}

export type PhotoSize = 'small' | 'medium' | 'large';

/** The smallest stored size that still looks sharp. Small is a square, so only avatars use it. */
export function photoSize(points: number, density: number, avatar: boolean): PhotoSize {
  const pixels = points * density;
  if (avatar) return pixels <= 360 ? 'small' : 'large';
  return pixels <= 800 ? 'medium' : 'large';
}

export const MAX_PHOTOS = 4;
export const DOUBLE_TAP_MS = 300;
export const heartFrames = [0, 0.32, 0.6, 1];
export const heartScale = [0.45, 1.18, 1, 0.9];

export function canPublish(text: string, count: number) {
  return count >= 0 && count <= MAX_PHOTOS && text.trim().length <= 2000 && (count > 0 || !!text.trim());
}

export function doubleTapAction(liked: boolean, disabled: boolean) {
  return disabled ? 'ignore' : liked ? 'animate' : 'like';
}

export function zoomTransform(scale: number, x: number, y: number, width: number, height: number, aspect = width / height) {
  const bounded = Math.max(1, Math.min(5, scale));
  const clamp = (value: number, frame: number, photo: number) => {
    const limit = Math.max(0, (bounded * photo - frame) / 2);
    return limit ? Math.max(-limit, Math.min(limit, value)) : 0;
  };
  return {
    scale: bounded,
    x: clamp(x, width, Math.min(width, height * aspect)),
    y: clamp(y, height, Math.min(height, width / aspect)),
  };
}
