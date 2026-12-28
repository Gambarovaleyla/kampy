import { createContext, ReactElement } from 'react';
import type { ClubGroup } from './api';

/** Shows the group of a club above the page of the club. The app fills it in, because the chat itself can open posts and pages. */
export const GroupSheet = createContext<(group: ClubGroup, close: () => void, onProfile: (id: string) => void) => ReactElement | null>(() => null);
