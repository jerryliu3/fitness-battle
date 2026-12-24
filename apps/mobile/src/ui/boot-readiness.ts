import { createContext, useContext } from "react";

/** True once per process after the launch splash has unmounted. */
export const BootOpenedContext = createContext(false);

export function useBootOpened() {
  return useContext(BootOpenedContext);
}