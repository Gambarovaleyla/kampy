import React, { ReactNode, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { MenuModal, MenuPanel, Option } from './BottomSheet';
import { api, errorMessage, Post } from './api';
import { Button, ErrorMessage } from './components';
import { Photo } from './Photos';
import { PostInput } from './PostText';
import { SheetPage } from './ProfileLists';
import { colors, type } from './theme';
import { publish, withQuote } from './timeline';

export function RepostSheet({ post, quotes, onRepost, close }: {
  /** The page with the quotes of this post. */
  quotes: ReactNode; post: Post; onRepost: () => void; close: () => void;
}) {
  const [page, setPage] = useState<'menu' | 'quote' | 'quotes'>('menu');
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dismiss = () => { if (!busy) close(); };

  async function submit() {
    if (busy || !body.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await api.createPost(body.trim(), [], { source_id: post.id });
      publish({ type: 'patch', id: post.id, change: old => withQuote(old, 1) });
      publish({ type: 'new' });
      close();
    } catch (e) { setError(errorMessage(e, 'İşlem tamamlanamadı.')); }
    finally { setBusy(false); }
  }

  const repostClosed = !post.reposted && post.can_repost === false;
  const quoteClosed = post.can_quote === false;
  const note = 'Gönderi sahibi buna izin vermiyor.';
  return <MenuModal close={dismiss}>
    {page === 'quotes' ? quotes : page === 'quote' ? <SheetPage title="Alıntıla" close={dismiss}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, gap: 16 }}>
        <PostInput value={body} onChangeText={setBody} multiline autoFocus editable={!busy} maxLength={2000}
          accessibilityLabel="Alıntı metni" placeholder="Düşüncelerini ekle" placeholderTextColor={colors.subtle} style={[type.body, s.input]} />
        <View style={s.card}>
          <Text style={type.label}>{post.display_name} {post.username && <Text style={type.small}>@{post.username}</Text>}</Text>
          {!!post.body && <Text numberOfLines={6} style={type.body}>{post.body}</Text>}
          {!!post.image_key && <Photo label="Alıntılanan fotoğraf" imageKey={post.image_key} width={260} style={s.photo} />}
        </View>
        <Text style={[type.small, { textAlign: 'right' }]}>{body.length}/2000</Text>
        <ErrorMessage message={error} />
        <Button label="Paylaş" disabled={!body.trim()} loading={busy} onPress={() => void submit()} />
      </ScrollView>
    </SheetPage> : <MenuPanel close={close}>
      <Option icon="repeat" label={post.reposted ? 'Yeniden paylaşımı geri al' : 'Yeniden paylaş'} danger={post.reposted}
        disabled={repostClosed} note={repostClosed ? note : undefined} onPress={() => { close(); onRepost(); }} />
      <Option icon="create-outline" label="Alıntıla" disabled={quoteClosed} note={quoteClosed ? note : undefined} onPress={() => setPage('quote')} />
      {!!post.quote_count && <Option icon="chatbox-ellipses-outline" label="Alıntıları görüntüle" note={post.quote_count + ' alıntı'} onPress={() => setPage('quotes')} />}
    </MenuPanel>}
  </MenuModal>;
}

const s = StyleSheet.create({
  input: { minHeight: 110, padding: 14, backgroundColor: colors.background, borderRadius: 14, textAlignVertical: 'top' },
  card: { gap: 8, padding: 14, borderRadius: 16, borderWidth: 1, borderColor: colors.border },
  photo: { width: '100%', height: 170, borderRadius: 12 },
});
