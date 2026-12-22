"use client";

import { useEffect } from "react";

import { useFollowed } from "@/lib/browser-store";

/** Cantidad de licitaciones seguidas en este navegador, junto al enlace "Seguidas". */
export function FollowedCount() {
  const count = useFollowed().length;
  if (!count) return null;
  return (
    <span className="num ml-1.5 inline-flex min-w-5 items-center justify-center rounded-full bg-stamp px-1.5 text-[11px] font-bold leading-5 text-white">
      {count}
      <span className="sr-only"> seguidas</span>
    </span>
  );
}

function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}

/** Atajo "/": lleva el foco al buscador de la página (el principal o el de la barra superior). */
export function SlashToSearch() {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey || isTyping(event.target)) return;
      const input = document.querySelector<HTMLInputElement>("#main-search, #top-search");
      if (!input) return;
      event.preventDefault();
      input.focus();
      input.select();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return null;
}
