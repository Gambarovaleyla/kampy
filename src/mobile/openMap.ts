import { Alert, Linking, Platform } from 'react-native';
import { openInMap, Spot } from './campusPlaces';

export async function openMap(place: Spot, university: string) {
  if (!await openInMap(url => Linking.openURL(url), Platform.OS, place, university)) {
    Alert.alert('Harita açılamadı', 'Telefonunda bir harita uygulaması bulunamadı.');
  }
}
