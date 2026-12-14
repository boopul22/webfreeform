/**
 * Google Picker loader. The script comes from apis.google.com, which the dashboard CSP allows only when Google
 * Sheets is available on this server (src/server/headers.ts). The Picker shows the user's spreadsheets; the one
 * they pick becomes visible to our app under the drive.file scope, and nothing else does.
 */

interface PickerDoc {
  id: string;
  name?: string;
}
interface PickerResult {
  action: string;
  docs?: PickerDoc[];
}
interface PickerBuilder {
  addView(v: unknown): PickerBuilder;
  setOAuthToken(t: string): PickerBuilder;
  setDeveloperKey(k: string): PickerBuilder;
  setAppId(id: string): PickerBuilder;
  setTitle(t: string): PickerBuilder;
  setCallback(cb: (r: PickerResult) => void): PickerBuilder;
  build(): { setVisible(v: boolean): void };
}
interface GoogleNs {
  picker: {
    PickerBuilder: new () => PickerBuilder;
    ViewId: { SPREADSHEETS: unknown };
    Action: { PICKED: string; CANCEL: string };
  };
}
declare global {
  interface Window {
    gapi?: { load(name: string, cb: () => void): void };
    google?: GoogleNs;
  }
}

let loading: Promise<void> | null = null;

function loadScript(): Promise<void> {
  if (window.google?.picker) return Promise.resolve();
  loading ??= new Promise<void>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://apis.google.com/js/api.js";
    s.async = true;
    s.onload = () => (window.gapi ? window.gapi.load("picker", () => resolve()) : reject(new Error("Google Picker did not load.")));
    s.onerror = () => {
      loading = null;
      reject(new Error("Google Picker did not load. Check your connection and try again."));
    };
    document.head.appendChild(s);
  });
  return loading;
}

/** Open the Picker; resolves with the picked spreadsheet, or null when the user closes it. */
export async function pickSpreadsheet(cfg: { accessToken: string; apiKey: string; appId: string }): Promise<PickerDoc | null> {
  await loadScript();
  const g = window.google;
  if (!g?.picker) throw new Error("Google Picker did not load.");
  return new Promise((resolve) => {
    const picker = new g.picker.PickerBuilder()
      .addView(g.picker.ViewId.SPREADSHEETS)
      .setOAuthToken(cfg.accessToken)
      .setDeveloperKey(cfg.apiKey)
      .setAppId(cfg.appId)
      .setTitle("Pick a spreadsheet for submissions")
      .setCallback((r) => {
        if (r.action === g.picker.Action.PICKED) resolve(r.docs?.[0] ?? null);
        else if (r.action === g.picker.Action.CANCEL) resolve(null);
      })
      .build();
    picker.setVisible(true);
  });
}
