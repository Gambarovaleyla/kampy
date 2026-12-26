export function activeToken(value: string, cursor: number) {
  return value.slice(0, cursor).match(/(?:^|[^\p{L}\p{M}\p{N}_])(@[a-zA-Z0-9_]{0,32}|#[\p{L}\p{M}\p{N}_]{0,64})$/u)?.[1];
}

export function completeToken(value: string, cursor: number, name: string, limit = 2000) {
  const token = activeToken(value, cursor);
  if (!token) return;
  const tail = value.slice(cursor).replace(/^[\p{L}\p{M}\p{N}_]*/u, '');
  const space = !tail || !/^[\s.,!?;:)]/.test(tail) ? ' ' : '';
  const head = value.slice(0, cursor - token.length) + token[0] + name + space;
  if (head.length + tail.length > limit) return;
  return { text: head + tail, cursor: head.length + Number(tail.startsWith(' ')) };
}

/** Types a bare @ or # at the cursor, with a space before it when it would otherwise stick to a word. */
export function startToken(value: string, cursor: number, mark: '@' | '#', limit = 2000) {
  const text = (/[\p{L}\p{M}\p{N}_@#]$/u.test(value.slice(0, cursor)) ? ' ' : '') + mark;
  if (value.length + text.length > limit) return;
  return { text: value.slice(0, cursor) + text + value.slice(cursor), cursor: cursor + text.length };
}

export function splitPost(value: string) {
  return value.split(/(?<![\p{L}\p{M}\p{N}_])(@[a-zA-Z0-9_]{3,32}|#[\p{L}\p{M}\p{N}_]{1,64})(?![\p{L}\p{M}\p{N}_])/u);
}
