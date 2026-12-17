// WAVFWD as an installed app is the web app inside a thin shell: Electron on a computer,
// Capacitor on a phone (see ../shells). The shell puts this object on the page before the app
// starts, and does the few things a page cannot do for itself there. In a browser there is none.
export type ShellFile = { name: string; data: Blob; type: string };

/** One tab in the phone's own tab bar. `symbol` names the system's icon for it. */
export type ShellTab = { id: string; title: string; symbol: string };

export type Shell = {
  platform: 'desktop' | 'ios' | 'android';
  /** Writes a file where the user will find it. Absent where a page's own download works. */
  saveFile?: (file: ShellFile) => Promise<void>;
  /** Opens the system share sheet with these files. Absent where there is no sheet. */
  shareFiles?: (files: ShellFile[], title: string) => Promise<'shared' | 'cancelled'>;
  /**
   * The phone's own tab bar, floating over the bottom of the page. `show` sets the tabs and the one
   * in view (or hides the bar) and resolves to the height the bar takes above the safe area.
   * Absent where the app draws its own navigation.
   */
  tabBar?: {
    show: (state: { tabs: ShellTab[]; selected: string | null; hidden: boolean }) => Promise<number>;
    onSelect: (tapped: (id: string) => void) => () => void;
  };
};

export const shell: Shell | null = (typeof window !== 'undefined' && (window as { wavfwdShell?: Shell }).wavfwdShell) || null;
