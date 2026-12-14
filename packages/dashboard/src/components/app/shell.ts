import { createContext, useContext } from "react";

/** Lets pages reach shell controls (mobile drawer, sidebar collapse, command palette) without prop drilling. */
export const ShellContext = createContext<{ openDrawer: () => void; openPalette: () => void; toggleSidebar: () => void; collapsed: boolean }>({
  openDrawer: () => {},
  openPalette: () => {},
  toggleSidebar: () => {},
  collapsed: false,
});
export const useShell = () => useContext(ShellContext);
