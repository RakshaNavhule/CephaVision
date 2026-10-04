export interface WorkspaceSettings {
  profileName: string;
  compactTables: boolean;
  includeLandmarks: boolean;
  includeMeasurements: boolean;
}

const DEFAULTS: WorkspaceSettings = { profileName: 'Dr. Raksha', compactTables: false, includeLandmarks: true, includeMeasurements: true };
export const SETTINGS_KEY = 'cephavision-settings';

export function readWorkspaceSettings(): WorkspaceSettings {
  try { return { ...DEFAULTS, ...JSON.parse(window.localStorage.getItem(SETTINGS_KEY) || '{}') }; }
  catch { return DEFAULTS; }
}
