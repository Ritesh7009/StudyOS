import { create } from "zustand";
import type { Full, Lesson, Module } from "../types";
export type Context = {
  course?: Full;
  module?: Module;
  lesson?: Lesson;
  kind?: string;
};
export const useDialog = create<{ mode: string; ctx: Context }>(() => ({
  mode: "",
  ctx: {},
}));
export function open(mode: string, ctx: Context = {}) {
  useDialog.setState({ mode, ctx });
}
export function close() {
  open("");
}
