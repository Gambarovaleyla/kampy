import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import React, { useState } from 'react';
import { Alert, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { AudienceOptions, MenuModal, MenuPanel, Option } from './BottomSheet';
import { PostInput } from './PostText';
import { api, Audience, errorMessage, Post, sessionEnded, User, Visibility } from './api';
import { CategoryButton, ChoiceRow } from './CategoryControls';
import { CollectionPicker } from './Collections';
import { categoryReady, losesAnswer } from './categories';
import { Button, ErrorMessage } from './components';
import { ReportForm, SheetPage } from './ProfileLists';
import { postLink } from './links';
import { isClub, managesPage } from './campusLife';
import { SendSheet } from './SendSheet';
import { deleteButtons, postActions } from './profileTools';
import { colors, type } from './theme';
import { publish } from './timeline';
import { clubAudiences, visibilities, visibilityKeys } from './visibility';

type Action = ReturnType<typeof postActions>[number];

export function PostMenu({ post, me, own, pinnedRepost, close }: {
  post: Post; me: User; own: boolean; close: () => void;
  /** The viewer's own pinned repost that brought this post here. */
  pinnedRepost?: Post;
}) {
  const pinTarget = pinnedRepost ?? post;
  const [mode, setMode] = useState<'menu' | 'edit' | 'report' | 'comments' | 'visible' | 'send' | 'collect'>('menu');
  const [body, setBody] = useState(post.body ?? '');
  const [category, setCategory] = useState(post.category);
  const [itemStatus, setItemStatus] = useState(post.item_status);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const options: Record<Action, [React.ComponentProps<typeof Ionicons>['name'], string]> = {
    edit: ['create-outline', 'Gönderiyi düzenle'],
    send: ['paper-plane-outline', 'Mesajla gönder'],
    collect: ['bookmarks-outline', 'Koleksiyona ekle'],
    share: ['share-outline', 'Bağlantıyı paylaş'],
    copy: ['link-outline', 'Bağlantıyı kopyala'],
    comments: ['chatbubbles-outline', 'Kimler yorum yapabilir?'],
    archive: ['archive-outline', 'Arşivle'],
    restore: ['arrow-undo-outline', 'Arşivden çıkar'],
    delete: ['trash-outline', post.is_repost ? 'Yeniden paylaşımı geri al' : 'Gönderiyi sil'],
    pin: ['pin-outline', pinTarget.pinned ? 'Sabitlemeyi kaldır' : 'Profile sabitle'],
    report: ['flag-outline', 'Şikâyet et'],
  };

  function patch(change: Partial<Post>, source?: { body: string | null }) {
    publish({ type: 'patch', id: post.id, change: old => ({ ...old, ...change }), source });
  }

  function gone() {
    if (post.is_repost && post.source) publish({ type: 'undo', id: post.source.id, author: post.author_id });
    else publish({ type: 'remove', id: post.id, ...(post.archived ? {} : { author: post.club ? undefined : post.author_id, source: post.source?.id }) });
  }

  /** Closes the menu and shows the change at once. `back` takes it away again when the server refuses it. */
  function quick(show: () => void, send: () => Promise<unknown>, back: () => void, done?: () => void) {
    close();
    show();
    send().then(done, e => {
      back();
      if (!sessionEnded(e)) Alert.alert('İşlem tamamlanamadı', errorMessage(e, 'Tekrar dene.'));
    });
  }
  function change(next: Partial<Post>, send: () => Promise<Partial<Post> | void>) {
    const old = Object.fromEntries(Object.keys(next).map(key => [key, post[key as keyof Post]])) as Partial<Post>;
    quick(() => patch(next), async () => { const saved = await send(); if (saved) patch(saved); }, () => patch(old));
  }
  const show = (visible_to: Visibility) => change({ visible_to, can_repost: visible_to === 'everyone', can_quote: visible_to === 'everyone' }, () => api.setVisibility(post.id, visible_to));
  /** The lists take a post back with their next load. */
  const renew = () => { publish({ type: 'stale' }); publish({ type: 'new' }); };

  async function apply(action: Action | 'watch' | 'returned' | 'keep', audience: Audience = post.audience) {
    switch (action) {
      case 'delete': return quick(gone, () => api.deletePost(post.id), renew);
      case 'archive': return quick(gone, () => api.archivePost(post.id, true), renew);
      case 'restore': return quick(gone, () => api.archivePost(post.id, false), renew, () => publish({ type: 'stale' }));
      // Out of the archive, where it would otherwise move by itself.
      case 'keep': return change({ expires_at: null }, async () => { await api.archivePost(post.id, false); });
      case 'returned': return change({ item_status: 'returned' }, () => api.setItemStatus(post.id, 'returned'));
      case 'watch': return change({ watching: !post.watching }, () => api.watch(post.id, !post.watching));
      case 'comments': return change({ audience, comments_closed: audience === 'closed' }, () => api.audience(post.id, audience));
      case 'pin': {
        const pin = (pinned: boolean, saved: boolean) => publish({ type: 'pin', id: pinTarget.id, author: pinTarget.author_id, pinned, saved });
        return quick(() => pin(!pinTarget.pinned, false), () => api.pin(pinTarget.id, !pinTarget.pinned), () => pin(!!pinTarget.pinned, true), () => pin(!pinTarget.pinned, true));
      }
    }
    setBusy(true);
    setError(null);
    try {
      switch (action) {
        case 'share':
          // iOS shows its share sheet on top of this menu, so the menu closes afterwards.
          await Share.share({ message: postLink(post.id) });
          break;
        case 'copy':
          if (!await Clipboard.setStringAsync(postLink(post.id))) throw new Error();
          close();
          Alert.alert('Bağlantı kopyalandı');
          return;
        case 'edit': {
          const { body: text, mentions, edited_at, category: saved, item_status, solved } = await api.editPost(post.id, body.trim(),
            post.club ? undefined : post.category && { category, item_status: category === 'lost_found' ? itemStatus : undefined });
          patch({ body: text, mentions, edited_at, category: saved, item_status, solved }, { body: text });
          break;
        }
      }
      close();
    } catch (e) { setError(errorMessage(e, 'İşlem tamamlanamadı. Tekrar dene.')); }
    finally { setBusy(false); }
  }

  function choose(action: Action) {
    setError(null);
    if (action === 'comments' || action === 'edit' || action === 'report' || action === 'send' || action === 'collect') return setMode(action);
    if (action === 'delete') {
      Alert.alert('Gönderiyi sil?', (own ? 'Gönderin' : 'Kulübünün duyurusu') + ' ve yanıtları artık görünmeyecek. Bu işlem geri alınamaz.',
        deleteButtons(() => void apply('delete')));
      return;
    }
    void apply(action);
  }

  function saveEdit() {
    if (!losesAnswer(post, category)) return void apply('edit');
    Alert.alert('Kategori değişsin mi?', 'Bu soru çözüldü. Başka bir kategoriye alırsan doğru cevap seçimi kaldırılır.', [
      { text: 'Vazgeç', style: 'cancel' },
      { text: 'Değiştir', onPress: () => void apply('edit') },
    ]);
  }

  const relabelled = category !== post.category || (category === 'lost_found' && itemStatus !== post.item_status);
  const dismiss = () => { if (!busy) close(); };
  if (mode === 'menu' || mode === 'comments' || mode === 'visible') return <MenuModal close={dismiss}>
    <MenuPanel title={mode === 'comments' ? options.comments[1] : mode === 'visible' ? 'Gönderimi kimler görsün?' : undefined} close={dismiss}>
      {mode === 'comments' ? <AudienceOptions<Audience> options={post.club ? clubAudiences : audiences} value={post.audience} disabled={busy} onChange={value => void apply('comments', value)} />
      : mode === 'visible' ? visibilityKeys.map(key => <ChoiceRow key={key} icon={visibilities[key].icon} label={visibilities[key].label} note={visibilities[key].note} selected={post.visible_to === key}
        onPress={() => post.visible_to === key ? close() : show(key)} />) : <>
        {own && !post.archived && post.category === 'lost_found' && post.item_status !== 'returned' && <Option icon="checkmark-circle-outline"
          label="Sahibine ulaştı" disabled={busy} onPress={() => void apply('returned')} />}
        {own && !post.archived && !!post.expires_at && <Option icon="infinite-outline" label="Süreyi kaldır" note="Gönderi kalıcı olur. Sonradan yeniden süre eklenemez."
          disabled={busy} onPress={() => void apply('keep')} />}
        {own && !post.archived && !post.is_repost && !post.club && post.visible_to && <Option icon={visibilities[post.visible_to].icon} label="Kimler görebilir?" note={visibilities[post.visible_to].label}
          disabled={busy} onPress={() => setMode('visible')} />}
        {!own && !post.archived && <Option icon={post.watching ? 'notifications-off-outline' : 'notifications-outline'} disabled={busy}
          label={'Yorum bildirimlerini ' + (post.watching ? 'kapat' : 'aç')} onPress={() => void apply('watch')} />}
        {postActions(own, post.archived, !!pinnedRepost, post.club ? managesPage(post.club.role) ? 'manage' : 'other' : undefined).map(action => {
          if (post.is_repost && (action === 'edit' || action === 'archive')) return null;
          // Clubs do not write messages.
          if (action === 'send' && (post.is_repost || isClub(me))) return null;
          // Nobody could open it.
          if (post.visible_to === 'me' && (action === 'send' || action === 'share' || action === 'copy' || action === 'comments')) return null;
          const [icon, label] = options[action];
          return <Option key={action} icon={icon} label={label} disabled={busy} danger={action === 'delete' || action === 'report'}
            note={action === 'archive' ? 'Yalnızca sen görebilirsin. Sabitleme kaldırılır.' : action === 'restore' ? 'Yeniden görünür ve kalıcı olur.' : undefined} onPress={() => choose(action)} />;
        })}
      </>}
      <ErrorMessage message={error} />
    </MenuPanel>
  </MenuModal>;
  if (mode === 'collect') return <MenuModal close={close}><CollectionPicker post={post.id} close={close} /></MenuModal>;
  if (mode === 'send') return <MenuModal close={close}><SendSheet shared={{ post_id: post.id }} me={me} close={close} /></MenuModal>;
  return <MenuModal close={dismiss}>
    <SheetPage title={mode === 'report' ? 'Gönderiyi şikâyet et' : 'Gönderiyi düzenle'} close={dismiss}>
      {mode === 'report' ? <ReportForm kind="post" id={post.id} close={close} /> : <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
        <PostInput accessibilityLabel="Gönderi metni" value={body} onChangeText={setBody} multiline
          autoFocus editable={!busy} maxLength={2000} style={[type.body, s.input]} />
        <Text style={type.small}>{body.length} / 2000</Text>
        {post.category && !post.club && <CategoryButton value={category} status={itemStatus} returned={post.category === 'lost_found'} disabled={busy}
          onChange={(next, status) => { setCategory(next); setItemStatus(status); }} />}
        <Button label="Değişiklikleri kaydet" loading={busy} disabled={(!body.trim() && !post.image_key) || !categoryReady(category, itemStatus) || (body.trim() === (post.body ?? '') && !relabelled)}
          onPress={saveEdit} />
        <ErrorMessage message={error} />
      </ScrollView>}
    </SheetPage>
  </MenuModal>;
}

const audiences = ['everyone', 'followers', 'following', 'mentioned', 'closed'] as const;
const s = StyleSheet.create({
  content: { padding: 20, gap: 12, maxWidth: 680, width: '100%', alignSelf: 'center' },
  input: { minHeight: 160, maxHeight: 300, textAlignVertical: 'top', borderRadius: 16, padding: 14, backgroundColor: colors.background },
});
