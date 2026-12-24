export function profileLink(id: string) {
  return 'kampy://profile/' + id;
}

export function linkedProfile(url: string | null | undefined) {
  return url?.match(/^kampy:\/\/profile\/([1-9][0-9]{0,19})\/?$/)?.[1];
}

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
