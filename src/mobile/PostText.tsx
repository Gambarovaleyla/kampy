import React, { useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, TextInputProps } from 'react-native';
import { api, Suggestion } from './api';
import { activeToken, completeToken, splitPost, startToken } from './postTokens';
import { colors, type } from './theme';

export type InputRef = React.RefObject<React.ComponentRef<typeof TextInput> | null>;
/** Lets a toolbar type @ or # into the field. */
export type StartToken = (mark: '@' | '#') => void;

/** `compact` shows fewer suggestions, above the field, for an input that sits on the keyboard. */
export function PostInput({ value, onChangeText, inputRef, startRef, compact = false, ...props }: TextInputProps & {
  value: string; onChangeText: (text: string) => void; inputRef?: InputRef; startRef?: React.RefObject<StartToken | null>; compact?: boolean;
}) {
  const own = useRef<React.ComponentRef<typeof TextInput>>(null);
  const ref = inputRef ?? own;
  const [cursor, setCursor] = useState(value.length);
  const [items, setItems] = useState<Suggestion[]>([]);
  const token = activeToken(value, cursor);
  useEffect(() => {
    setItems([]);
    if (!token) return;
    let active = true;
    const timer = setTimeout(() => {
      api.suggestions(token).then(rows => { if (active) setItems(rows); }).catch(() => {});
    }, 220);
    return () => { active = false; clearTimeout(timer); };
  }, [token]);

  function put(next?: { text: string; cursor: number }) {
    if (!next) return;
    onChangeText(next.text);
    setCursor(next.cursor);
    requestAnimationFrame(() => ref.current?.setSelection(next.cursor, next.cursor));
  }
  useImperativeHandle(startRef, () => mark => {
    ref.current?.focus();
    put(startToken(value, cursor, mark, props.maxLength));
  });
  const suggestions = token && items.slice(0, compact ? 3 : undefined).map(item => <Pressable key={item.value} accessibilityRole="button" disabled={props.editable === false}
    style={s.item} onPress={() => put(completeToken(value, cursor, item.value, props.maxLength))}>
    <Text style={s.link}>{token[0]}{item.value}</Text>
    <Text style={type.small}>{item.label}{token[0] === '#' ? ' gönderi' : ''}</Text>
  </Pressable>);
  return <>
    {compact && suggestions}
    <TextInput key="input" ref={ref} {...props} value={value} onChangeText={onChangeText}
      onSelectionChange={e => setCursor(e.nativeEvent.selection.end)} />
    {!compact && suggestions}
  </>;
}

export function PostBody({ post, visit, search }: {
  post: { body: string | null; mentions?: Partial<Record<string, string>> }; visit: (id: string) => void; /** Without it tags are plain text. */ search?: (tag: string) => void;
}) {
  const parts = splitPost(post.body ?? '');
  return <Text style={type.body}>{parts.map((part, i) => {
    if (i % 2 === 0) return part;
    const name = part.slice(1);
    const id = post.mentions?.[name.toLowerCase()];
    if (part[0] === '@' ? !id : !search) return part;
    return <Text key={i} accessibilityRole="link" style={s.link} onPress={e => {
      e.stopPropagation();
      if (part[0] === '#') search?.(name);
      else if (id) visit(id);
    }}>{part}</Text>;
  })}</Text>;
}

const s = StyleSheet.create({
  item: { padding: 10, gap: 3, borderBottomColor: colors.hairline, borderBottomWidth: 1 },
  link: { ...type.label, color: colors.primary },
});
