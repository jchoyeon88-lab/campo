import type { DefaultMode } from './model.ts';

export interface DefaultModeStorage {
  read(): Promise<DefaultMode | null>;
  write(mode: DefaultMode): Promise<void>;
}

async function settingsFile() {
  const fs = await import('expo-file-system/legacy');
  if (!fs.documentDirectory) throw Error('기기 저장 공간을 사용할 수 없습니다.');
  return { fs, path: `${fs.documentDirectory}campo-default-mode-v1.txt` };
}

export const deviceDefaultMode: DefaultModeStorage = {
  async read() {
    const { fs, path } = await settingsFile();
    if (!(await fs.getInfoAsync(path)).exists) return null;
    const mode = await fs.readAsStringAsync(path);
    return mode === 'shortest' || mode === 'step_free' || mode === 'wheelchair' ? mode : null;
  },
  async write(mode) {
    const { fs, path } = await settingsFile();
    await fs.writeAsStringAsync(path, mode);
  },
};
