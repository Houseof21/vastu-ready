"use client";

import * as React from "react";

/**
 * Who is looking at the workspace. "You" is only ever the signed-in viewer.
 * When an agent previews the buyer's view, everyone is shown by name so the
 * agent never sees the client's own message labelled "You".
 */
const PreviewContext = React.createContext(false);

export function ViewerPreview({ previewing, children }: { previewing: boolean; children: React.ReactNode }) {
  return <PreviewContext.Provider value={previewing}>{children}</PreviewContext.Provider>;
}

export function useYouLabel(): (isMe: boolean, name: string) => string {
  const previewing = React.useContext(PreviewContext);
  return React.useCallback((isMe: boolean, name: string) => (isMe && !previewing ? "You" : name), [previewing]);
}
