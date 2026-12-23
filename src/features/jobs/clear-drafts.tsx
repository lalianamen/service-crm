"use client";

import { useEffect } from "react";
import { clearDrafts } from "./draft";

export function ClearDrafts() {
  useEffect(clearDrafts, []);
  return null;
}
