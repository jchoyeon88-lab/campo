// Test-only GPS. Denied by default; a scenario may set window.__campoGps to simulate a granted fix.
type Gps = { lat: number; lng: number } | undefined;
const device = window as unknown as {
  __campoGps?: Gps;
  __campoPermission?: 'granted' | 'undetermined' | 'blocked' | 'error';
  __campoFinishPermission?: () => void;
  __campoPausePermission?: boolean;
  __campoPermissionReads?: number;
  __campoPermissionRequests?: number;
};
const fix = (): Gps => device.__campoGps;
export const Accuracy = { High: 1, BestForNavigation: 2 };
function permission() {
  const current = device.__campoPermission;
  if (current === 'error') throw Error('Test permission query failure');
  const status = current === 'granted' || (!current && fix()) ? 'granted' : current === 'undetermined' ? 'undetermined' : 'denied';
  return { status, granted: status === 'granted', canAskAgain: current !== 'blocked' };
}
export async function requestForegroundPermissionsAsync() {
  device.__campoPermissionRequests = (device.__campoPermissionRequests ?? 0) + 1;
  return permission();
}
export async function getForegroundPermissionsAsync() {
  device.__campoPermissionReads = (device.__campoPermissionReads ?? 0) + 1;
  if (device.__campoPausePermission) await new Promise<void>((resolve) => { device.__campoFinishPermission = resolve; });
  return permission();
}
export async function getCurrentPositionAsync() {
  const value = fix();
  if (!value) throw Error('Test harness has no device GPS');
  return { timestamp: Date.now(), coords: { latitude: value.lat, longitude: value.lng, accuracy: 5, altitude: null, altitudeAccuracy: null, heading: null, speed: null } };
}
export async function watchPositionAsync() { throw Error('Test harness has no device GPS'); }
