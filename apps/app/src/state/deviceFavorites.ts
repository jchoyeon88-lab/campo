import { favoritesStorage } from './favoritesStorage.ts';

async function fileFor(slot: number) {
  const fs = await import('expo-file-system/legacy');
  if (!fs.documentDirectory) throw new Error('기기 저장 공간을 사용할 수 없습니다.');
  return { fs, path: `${fs.documentDirectory}campo-favorites-v1-${slot}.json` };
}

// Expo already installs and autolinks expo-file-system as part of the app runtime.
export const deviceFavorites = favoritesStorage(async (slot) => {
  const { fs, path } = await fileFor(slot);
  if (!(await fs.getInfoAsync(path)).exists) return null;
  return fs.readAsStringAsync(path);
}, async (slot, text) => {
  const { fs, path } = await fileFor(slot);
  await fs.writeAsStringAsync(path, text);
});
