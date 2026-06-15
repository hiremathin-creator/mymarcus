import { createContext, useContext, useState } from "react";
import type { ReactNode } from "react";
import { createElement } from "react";

interface AddPersonWizardCtxValue {
  isOpen: boolean;
  open: () => void;
  close: () => void;
}

const AddPersonWizardCtx = createContext<AddPersonWizardCtxValue | null>(null);

export function AddPersonWizardProvider({ children }: { children: ReactNode }) {
  const [isOpen, setIsOpen] = useState(false);
  return createElement(
    AddPersonWizardCtx.Provider,
    { value: { isOpen, open: () => setIsOpen(true), close: () => setIsOpen(false) } },
    children
  );
}

export function useAddPersonWizard(): AddPersonWizardCtxValue {
  const ctx = useContext(AddPersonWizardCtx);
  if (!ctx) throw new Error("useAddPersonWizard must be used within AddPersonWizardProvider");
  return ctx;
}
