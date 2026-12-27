import type { User } from './api';

/** The accounts that are signed in on this phone. Each has a slot, which keeps its session and its files apart from the others. */
export const MAX_ACCOUNTS = 5;
export type Account = Pick<User, 'id' | 'display_name' | 'username' | 'avatar_key' | 'email'> & { slot: number; club: boolean; waiting: boolean };
export type Accounts = { open: number; list: Account[] };

const free = (list: Account[]) => Array.from({ length: MAX_ACCOUNTS }, (_, slot) => slot).find(slot => !list.some(item => item.slot === slot));

/** Signing in again to an account that is already here takes its slot. Nothing is returned when every slot is taken. */
export const slotFor = ({ list }: Accounts, id: string) => list.find(item => item.id === id)?.slot ?? free(list);

/** Keeps the name and photo in the list up to date. The order never changes, so nobody taps the wrong row. */
export function withAccount(accounts: Accounts, slot: number, user: User): Accounts {
  const { id, display_name, username, avatar_key, email } = user;
  const row = { slot, id, display_name, username, avatar_key, email, club: user.account_type === 'club',
    waiting: user.account_type === 'club' && user.club?.state !== 'open' };
  const known = accounts.list.some(item => item.slot === slot);
  return { ...accounts, list: known ? accounts.list.map(item => item.slot === slot ? row : item) : [...accounts.list, row] };
}

export const withoutSlot = (accounts: Accounts, slot: number): Accounts => ({ ...accounts, list: accounts.list.filter(item => item.slot !== slot) });

/** A damaged list only loses names: the session in the first slot is still found. */
export function readAccounts(json: string | null): Accounts {
  try {
    const { open, list } = JSON.parse(json ?? '') as Accounts;
    const valid = (slot: unknown) => Number.isInteger(slot) && (slot as number) >= 0 && (slot as number) < MAX_ACCOUNTS;
    if (valid(open) && Array.isArray(list)) return { open, list: list.filter(item => valid(item?.slot) && typeof item.id === 'string') };
  } catch { /* Nothing was saved yet. */ }
  return { open: 0, list: [] };
}

export const accountNote = (account: Account) => account.waiting ? 'Kulüp · Onay bekliyor' : account.club ? 'Kulüp hesabı'
  : account.username ? '@' + account.username : account.email;
