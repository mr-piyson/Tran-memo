import { create } from "zustand";

export type DialogName =
  | "newEntity"
  | "editEntity"
  | "newInvoice"
  | "editInvoice"
  | null;

export interface ConfirmRequest {
  title: string;
  description: string;
  confirmLabel?: string;
  onConfirm: () => void | Promise<void>;
}

interface UIState {
  dialog: DialogName;
  dialogTargetId: number | null;
  openDialog: (dialog: Exclude<DialogName, null>, targetId?: number | null) => void;
  closeDialog: () => void;

  /** Nested contact picker shown on top of the entity dialog. */
  contactPickerOpen: boolean;
  openContactPicker: () => void;
  closeContactPicker: () => void;

  error: string | null;
  setError: (message: string | null) => void;

  confirm: ConfirmRequest | null;
  requestConfirm: (request: ConfirmRequest) => void;
  closeConfirm: () => void;
}

export const useUIStore = create<UIState>()((set) => ({
  dialog: null,
  dialogTargetId: null,
  openDialog: (dialog, targetId = null) => set({ dialog, dialogTargetId: targetId }),
  closeDialog: () => set({ dialog: null, dialogTargetId: null, contactPickerOpen: false }),

  contactPickerOpen: false,
  openContactPicker: () => set({ contactPickerOpen: true }),
  closeContactPicker: () => set({ contactPickerOpen: false }),

  error: null,
  setError: (error) => set({ error }),

  confirm: null,
  requestConfirm: (confirm) => set({ confirm }),
  closeConfirm: () => set({ confirm: null }),
}));
