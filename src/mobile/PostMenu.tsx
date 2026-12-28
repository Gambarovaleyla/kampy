import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import React, { useState } from 'react';
import { Alert, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { AudienceOptions, MenuModal, MenuPanel, Option } from './BottomSheet';
import { PostInput } from './PostText';
import { api, Audience, errorMessage, Post, User } from './api';
import { CategoryButton } from './CategoryControls';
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

type Action = ReturnType<typeof postActions>[number];

export function PostMenu({ post, me, own, pinnedRepost, close }: {
  post: Post; me: User; own: boolean; close: () => void;
  /** The viewer's own pinned repost that brought this post here. */
  pinnedRepost?: Post;
}) {
  const pinTarget = pinnedRepost ?? post;
  const [mode, setMode] = useState<'menu' | 'edit' | 'report' | 'comments' | 'send' | 'collect'>('menu');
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

  async function apply(action: Action | 'watch' | 'returned' | 'keep', audience: Audience = post.audience) {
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
        case 'delete': await api.deletePost(post.id); gone(); break;
        case 'archive': await api.archivePost(post.id, true); gone(); break;
        case 'restore':
          await api.archivePost(post.id, false);
          gone();
          publish({ type: 'stale' });
          break;
        // Out of the archive, where it would otherwise move by itself.
        case 'keep': await api.archivePost(post.id, false); patch({ expires_at: null }); break;
        case 'returned': patch(await api.setItemStatus(post.id, 'returned')); break;
        case 'watch': patch(await api.watch(post.id, !post.watching)); break;
        case 'comments': patch(await api.audience(post.id, audience)); break;
        case 'pin': {
          const { pinned } = await api.pin(pinTarget.id, !pinTarget.pinned);
          publish({ type: 'pin', id: pinTarget.id, author: pinTarget.author_id, pinned });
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
  if (mode === 'menu' || mode === 'comments') return <MenuModal close={dismiss}>
    <MenuPanel title={mode === 'comments' ? options.comments[1] : undefined} close={dismiss}>
      {mode === 'comments' ? <AudienceOptions<Audience> options={post.club ? clubAudiences : audiences} value={post.audience} disabled={busy} onChange={value => void apply('comments', value)} /> : <>
        {own && !post.archived && post.category === 'lost_found' && post.item_status !== 'returned' && <Option icon="checkmark-circle-outline"
          label="Sahibine ulaştı" disabled={busy} onPress={() => void apply('returned')} />}
        {own && !post.archived && !!post.expires_at && <Option icon="infinite-outline" label="Süreyi kaldır" note="Gönderi kalıcı olur. Sonradan yeniden süre eklenemez."
          disabled={busy} onPress={() => void apply('keep')} />}
        {!own && !post.archived && <Option icon={post.watching ? 'notifications-off-outline' : 'notifications-outline'} disabled={busy}
          label={'Yorum bildirimlerini ' + (post.watching ? 'kapat' : 'aç')} onPress={() => void apply('watch')} />}
        {postActions(own, post.archived, !!pinnedRepost, post.club ? managesPage(post.club.role) ? 'manage' : 'other' : undefined).map(action => {
          if (post.is_repost && (action === 'edit' || action === 'archive')) return null;
          // Clubs do not write messages.
          if (action === 'send' && (post.is_repost || isClub(me))) return null;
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
// The other choices are about the followers of one student.
const clubAudiences = ['everyone', 'closed'] as const;
const s = StyleSheet.create({
  content: { padding: 20, gap: 12, maxWidth: 680, width: '100%', alignSelf: 'center' },
  input: { minHeight: 160, maxHeight: 300, textAlignVertical: 'top', borderRadius: 16, padding: 14, backgroundColor: colors.background },
});
