import { RefObject, useEffect, useRef } from 'react';
import { NativeScrollEvent, NativeSyntheticEvent, useWindowDimensions } from 'react-native';

/** The scroll position of one list. The parent owns it, so it can line the lists of a profile up with each other. */
export type Place = { offset: number; header: number; want?: number; floor?: number };
type Scroller = { scrollToOffset: (target: { offset: number; animated?: boolean }) => void };

export const newPlace = (): Place => ({ offset: 0, header: 0 });

/** Asks the list to open at an offset, also when it is not mounted or filled yet. */
export function moveTo(place: Place, offset: number) {
  place.want = offset;
  place.floor = offset;
}

export function useListPlace(given: Place | undefined, list: RefObject<Scroller | null>) {
  const own = useRef(newPlace());
  const place = given ?? own.current;
  const { height } = useWindowDimensions();
  const viewport = useRef(height);
  const content = useRef(0);

  function settle() {
    if (place.want === undefined || content.current < place.want + viewport.current) return;
    list.current?.scrollToOffset({ offset: place.want, animated: false });
    place.offset = place.want;
    place.want = undefined;
  }
  useEffect(settle);

  return {
    place,
    // A short list needs room below it, or the header would slide back in.
    minHeight: place.floor ? place.floor + height : undefined,
    onHeader: (event: { nativeEvent: { layout: { height: number } } }) => { place.header = event.nativeEvent.layout.height; },
    props: {
      scrollEventThrottle: 100,
      onLayout: (event: { nativeEvent: { layout: { height: number } } }) => { viewport.current = event.nativeEvent.layout.height; },
      onContentSizeChange: (_: number, size: number) => { content.current = size; settle(); },
      onScroll: (event: NativeSyntheticEvent<NativeScrollEvent>) => {
        if (place.want === undefined) place.offset = event.nativeEvent.contentOffset.y;
      },
    },
  };
}
