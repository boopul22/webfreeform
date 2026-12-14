/** Screens in the hero app window, in chip order. `side` is the sidebar item that lights up for each one. */
export const heroScreens = [
  { id: "inbox", label: "Inbox", side: "form" },
  { id: "spam", label: "Spam folder", side: "form" },
  { id: "email", label: "Notification email", side: "form" },
  { id: "setup", label: "Setup code", side: "form" },
  { id: "recipients", label: "Verified recipients", side: "emails" },
  { id: "settings", label: "Form settings", side: "form" },
] as const;
