import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type Auth,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../firebase-applet-config.json';
import {
  SHEET_REGISTRY_COLUMNS,
  SHEET_REGISTRY_SHEET_TITLE,
  buildSheetRangeA1,
  buildSpreadsheetWebUrl,
  extractSpreadsheetId,
  generateDeterministicPlayerCode,
  parseSheetRowsToRegistryEntries,
  planPlayerSheetUpsert,
  type SheetPlayerRegistryEntry,
} from './googleSheetRegistry';

export {
  SHEET_REGISTRY_COLUMNS,
  SHEET_REGISTRY_SHEET_TITLE,
  buildSpreadsheetWebUrl,
  extractSpreadsheetId,
  generateDeterministicPlayerCode,
};
export type { SheetPlayerRegistryEntry };

export const GOOGLE_SHEETS_SCOPES = [
  'https://www.googleapis.com/auth/spreadsheets',
] as const;

export const LINKED_SHEET_STORAGE_KEY = 'snooker_player_sheet_link_v1';

export interface LinkedSheetConfig {
  spreadsheetId: string;
  spreadsheetTitle: string;
  sheetTabTitle: string;
  lastSyncedAt: string;
  lastPlayerCount: number;
}

export interface AuthSessionSnapshot {
  uid: string;
  displayName: string;
  email: string;
  photoUrl: string;
  playerId: string;
  hasSheetsToken: boolean;
}

let cachedFirebaseApp: FirebaseApp | null = null;
let cachedFirebaseAuth: Auth | null = null;
// Access token is kept strictly in memory (never localStorage or sessionStorage).
let cachedAccessToken: string | null = null;
let isSigningIn = false;

function ensureFirebaseAuth(): Auth {
  if (cachedFirebaseAuth) return cachedFirebaseAuth;
  cachedFirebaseApp = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
  cachedFirebaseAuth = getAuth(cachedFirebaseApp);
  return cachedFirebaseAuth;
}

function buildGoogleProvider(): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  for (const scope of GOOGLE_SHEETS_SCOPES) {
    provider.addScope(scope);
  }
  provider.setCustomParameters({ prompt: 'select_account' });
  return provider;
}

export function userToAuthSnapshot(user: User | null): AuthSessionSnapshot | null {
  if (!user) return null;
  const displayName =
    (user.displayName ?? '').trim() ||
    (user.email ? user.email.split('@')[0] : '') ||
    'Player';
  return {
    uid: user.uid,
    displayName: displayName.slice(0, 18),
    email: user.email ?? '',
    photoUrl: user.photoURL ?? '',
    playerId: generateDeterministicPlayerCode(user.uid),
    hasSheetsToken: Boolean(cachedAccessToken),
  };
}

export function initGoogleAuthObserver(
  onUpdate: (snapshot: AuthSessionSnapshot | null, user: User | null) => void,
): () => void {
  const auth = ensureFirebaseAuth();
  return onAuthStateChanged(auth, (user) => {
    if (!user) {
      cachedAccessToken = null;
    } else if (!cachedAccessToken && !isSigningIn) {
      cachedAccessToken = null;
    }
    onUpdate(userToAuthSnapshot(user), user);
  });
}

export async function signInWithGoogleForSheets(): Promise<{
  snapshot: AuthSessionSnapshot;
  accessToken: string;
}> {
  const auth = ensureFirebaseAuth();
  const provider = buildGoogleProvider();
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('ไม่สามารถรับสิทธิ์เข้าถึง Google Sheets ได้ กรุณาลองเข้าสู่ระบบอีกครั้ง');
    }
    cachedAccessToken = credential.accessToken;
    const snap = userToAuthSnapshot(result.user);
    if (!snap) {
      throw new Error('ไม่พบข้อมูลบัญชีหลังเข้าสู่ระบบ');
    }
    return {
      snapshot: snap,
      accessToken: cachedAccessToken,
    };
  } finally {
    isSigningIn = false;
  }
}

export async function signOutGoogleAccount(): Promise<void> {
  cachedAccessToken = null;
  const auth = ensureFirebaseAuth();
  await signOut(auth);
}

export function getCachedSheetsAccessToken(): string | null {
  return cachedAccessToken;
}

export function loadLinkedSheetConfig(): LinkedSheetConfig | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(LINKED_SHEET_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LinkedSheetConfig>;
    const cleanId = extractSpreadsheetId(parsed.spreadsheetId ?? '');
    if (!cleanId) return null;
    return {
      spreadsheetId: cleanId,
      spreadsheetTitle: String(parsed.spreadsheetTitle ?? 'ทะเบียนรหัสผู้เล่น').slice(0, 80),
      sheetTabTitle: String(parsed.sheetTabTitle ?? SHEET_REGISTRY_SHEET_TITLE).slice(0, 60),
      lastSyncedAt: String(parsed.lastSyncedAt ?? ''),
      lastPlayerCount: Math.max(0, Number(parsed.lastPlayerCount) || 0),
    };
  } catch {
    return null;
  }
}

export function saveLinkedSheetConfig(cfg: LinkedSheetConfig | null): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    if (!cfg) {
      window.localStorage.removeItem(LINKED_SHEET_STORAGE_KEY);
      return;
    }
    window.localStorage.setItem(LINKED_SHEET_STORAGE_KEY, JSON.stringify(cfg));
  } catch {
    // Ignore storage errors
  }
}

async function sheetsApiFetch<T>(
  accessToken: string,
  url: string,
  init: RequestInit = {},
): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      ...(init.headers ?? {}),
    },
  });
  const text = await res.text();
  let json: unknown = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  if (!res.ok) {
    const errObj = json as { error?: { message?: string; status?: string } } | null;
    const msg = errObj?.error?.message || `Google Sheets API error (${res.status})`;
    if (res.status === 401) {
      cachedAccessToken = null;
    }
    throw new Error(msg);
  }
  return json as T;
}

export async function fetchSpreadsheetMetadata(
  accessToken: string,
  spreadsheetId: string,
): Promise<{
  spreadsheetId: string;
  title: string;
  firstSheetTitle: string;
  sheetTitles: string[];
}> {
  const cleanId = extractSpreadsheetId(spreadsheetId);
  if (!cleanId) {
    throw new Error('รหัสหรือลิงก์ Google Sheet ไม่ถูกต้อง');
  }
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
    cleanId,
  )}?fields=spreadsheetId,properties.title,sheets.properties.title`;
  const data = await sheetsApiFetch<{
    spreadsheetId?: string;
    properties?: { title?: string };
    sheets?: Array<{ properties?: { title?: string } }>;
  }>(accessToken, url, { method: 'GET' });

  const sheetTitles = (data.sheets ?? [])
    .map((s) => s.properties?.title?.trim() ?? '')
    .filter(Boolean);
  const firstSheetTitle =
    sheetTitles.find((t) => t === SHEET_REGISTRY_SHEET_TITLE) ?? sheetTitles[0] ?? 'Sheet1';

  return {
    spreadsheetId: data.spreadsheetId || cleanId,
    title: data.properties?.title?.trim() || 'Google Sheet',
    firstSheetTitle,
    sheetTitles,
  };
}

export async function createPlayerRegistrySpreadsheet(
  accessToken: string,
  title = 'Royal Snooker 3D - ทะเบียนรหัสผู้เล่น',
): Promise<{
  spreadsheetId: string;
  title: string;
  sheetTabTitle: string;
  spreadsheetUrl: string;
}> {
  const created = await sheetsApiFetch<{
    spreadsheetId: string;
    spreadsheetUrl?: string;
    properties?: { title?: string };
    sheets?: Array<{ properties?: { sheetId?: number; title?: string } }>;
  }>(accessToken, 'https://sheets.googleapis.com/v4/spreadsheets', {
    method: 'POST',
    body: JSON.stringify({
      properties: { title },
      sheets: [
        {
          properties: {
            title: SHEET_REGISTRY_SHEET_TITLE,
            gridProperties: { frozenRowCount: 1 },
          },
        },
      ],
    }),
  });

  const spreadsheetId = created.spreadsheetId;
  const sheetTabTitle =
    created.sheets?.[0]?.properties?.title?.trim() || SHEET_REGISTRY_SHEET_TITLE;
  const range = encodeURIComponent(buildSheetRangeA1(sheetTabTitle, 'A1:F1'));

  await sheetsApiFetch(
    accessToken,
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId,
    )}/values/${range}?valueInputOption=USER_ENTERED`,
    {
      method: 'PUT',
      body: JSON.stringify({
        values: [[...SHEET_REGISTRY_COLUMNS]],
      }),
    },
  );

  return {
    spreadsheetId,
    title: created.properties?.title?.trim() || title,
    sheetTabTitle,
    spreadsheetUrl: created.spreadsheetUrl || buildSpreadsheetWebUrl(spreadsheetId),
  };
}

export async function syncPlayerIdToSheet(
  accessToken: string,
  spreadsheetId: string,
  authUser: AuthSessionSnapshot,
): Promise<{
  config: LinkedSheetConfig;
  canonicalPlayerId: string;
  entries: SheetPlayerRegistryEntry[];
  action: 'updated' | 'appended';
}> {
  const meta = await fetchSpreadsheetMetadata(accessToken, spreadsheetId);
  const tabTitle = meta.firstSheetTitle;
  const readRange = encodeURIComponent(buildSheetRangeA1(tabTitle, 'A1:F500'));
  const readRes = await sheetsApiFetch<{ values?: unknown[][] }>(
    accessToken,
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      meta.spreadsheetId,
    )}/values/${readRange}`,
    { method: 'GET' },
  );

  const existingRows = Array.isArray(readRes.values) ? readRes.values : [];
  const nowIso = new Date().toISOString();
  const plan = planPlayerSheetUpsert(existingRows, {
    authUid: authUser.uid,
    preferredPlayerId: authUser.playerId,
    displayName: authUser.displayName,
    email: authUser.email,
    nowIso,
  });

  if (plan.needsHeaderRow) {
    const headerRange = encodeURIComponent(buildSheetRangeA1(tabTitle, 'A1:F1'));
    await sheetsApiFetch(
      accessToken,
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
        meta.spreadsheetId,
      )}/values/${headerRange}?valueInputOption=USER_ENTERED`,
      {
        method: 'PUT',
        body: JSON.stringify({ values: [[...SHEET_REGISTRY_COLUMNS]] }),
      },
    );
  }

  let action: 'updated' | 'appended' = 'appended';
  if (plan.mode === 'update' && plan.targetRowNumber) {
    action = 'updated';
    const rowRange = encodeURIComponent(
      buildSheetRangeA1(tabTitle, `A${plan.targetRowNumber}:F${plan.targetRowNumber}`),
    );
    await sheetsApiFetch(
      accessToken,
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
        meta.spreadsheetId,
      )}/values/${rowRange}?valueInputOption=USER_ENTERED`,
      {
        method: 'PUT',
        body: JSON.stringify({ values: [plan.rowValues] }),
      },
    );
  } else {
    action = 'appended';
    const appendRange = encodeURIComponent(buildSheetRangeA1(tabTitle, 'A1:F1'));
    await sheetsApiFetch(
      accessToken,
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
        meta.spreadsheetId,
      )}/values/${appendRange}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
      {
        method: 'POST',
        body: JSON.stringify({ values: [plan.rowValues] }),
      },
    );
  }

  // Read updated rows so UI displays current registry entries
  const refreshed = await sheetsApiFetch<{ values?: unknown[][] }>(
    accessToken,
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      meta.spreadsheetId,
    )}/values/${readRange}`,
    { method: 'GET' },
  );
  const entries = parseSheetRowsToRegistryEntries(refreshed.values ?? []);
  const config: LinkedSheetConfig = {
    spreadsheetId: meta.spreadsheetId,
    spreadsheetTitle: meta.title,
    sheetTabTitle: tabTitle,
    lastSyncedAt: nowIso,
    lastPlayerCount: entries.length,
  };
  saveLinkedSheetConfig(config);

  return {
    config,
    canonicalPlayerId: plan.canonicalPlayerId,
    entries,
    action,
  };
}
