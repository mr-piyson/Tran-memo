import { create } from "zustand";
import { persist } from "zustand/middleware";

export type DialogName =
  | "newEntity"
  | "editEntity"
  | "newInvoice"
  | "editInvoice"
  | null;

export interface Selection {
  entityId: number;
  invoiceId: number | null;
}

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

  /** Last valid selection, restored on cold start. Data itself lives in SQLite. */
  lastSelection: Selection | null;
  rememberSelection: (selection: Selection) => void;
}

export const useUIStore = create<UIState>()(
  persist(
    (set) => ({
      dialog: null,
      dialogTargetId: null,
      openDialog: (dialog, targetId = null) => set({ dialog, dialogTargetId: targetId }),
      closeDialog: () =>
        set({ dialog: null, dialogTargetId: null, contactPickerOpen: false }),

      contactPickerOpen: false,
      openContactPicker: () => set({ contactPickerOpen: true }),
      closeContactPicker: () => set({ contactPickerOpen: false }),

      error: null,
      setError: (error) => set({ error }),

      confirm: null,
      requestConfirm: (confirm) => set({ confirm }),
      closeConfirm: () => set({ confirm: null }),

      lastSelection: null,
      rememberSelection: (lastSelection) => set({ lastSelection }),
    }),
    {
      name: "ledger:ui",
      partialize: (state) => ({ lastSelection: state.lastSelection }),
    },
  ),
);
