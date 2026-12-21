/** Shared by the root layout (server) and ThemeToggle (client). Not a client module. */
export const THEME_KEY = "vr-theme";

/** Runs in <head> before first paint: applies the saved or system theme. */
export const THEME_SCRIPT = `(function(){try{var p=localStorage.getItem("${THEME_KEY}")||"system";var d=p==="dark"||(p==="system"&&window.matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.classList.toggle("dark",d);}catch(e){}})()`;
