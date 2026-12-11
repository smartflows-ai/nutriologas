// src/components/ui/feedback/layers.ts
// The layer scale. A side panel (FormPanel) sits on z-50, a dialog above it, and a notice above everything.
// Tailwind needs literal class names, so each layer keeps its class next to its number.
export const LAYER = { panel: 50, dialog: 60, toast: 70 } as const;

export const LAYER_CLASS = { panel: "z-50", dialog: "z-[60]", toast: "z-[70]" } as const;
