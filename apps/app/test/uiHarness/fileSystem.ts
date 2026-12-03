// Supports page reloads in the browser harness. Android uses Expo's actual document directory.
export const documentDirectory = 'fixture://';
export async function getInfoAsync(path: string) { return { exists: localStorage.getItem(path) !== null }; }
export async function readAsStringAsync(path: string) { return localStorage.getItem(path) ?? ''; }
export async function writeAsStringAsync(path: string, text: string) { localStorage.setItem(path, text); }
