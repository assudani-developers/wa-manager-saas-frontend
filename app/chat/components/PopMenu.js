"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";

/** A small menu opened at a point on screen: { x, y, items: [{ icon, label, onClick, danger }] } */
export default function PopMenu({ x, y, items, onClose }) {
  const ref = useRef(null);
  const [pos, setPos] = useState({ left: x, top: y });

  useLayoutEffect(() => {
    const box = ref.current.getBoundingClientRect();
    setPos({
      left: Math.max(8, Math.min(x, window.innerWidth - box.width - 8)),
      top: Math.max(8, y + box.height > window.innerHeight - 8 ? y - box.height : y),
    });
    ref.current.querySelector("button")?.focus({ preventScroll: true });
  }, [x, y]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  return (
    <>
      <div className="ch-scrim" onClick={onClose} onContextMenu={(e) => { e.preventDefault(); onClose(); }} />
      <div ref={ref} className="ch-pop" role="menu" style={pos}>
        {items.filter(Boolean).map((item) => (
          <button
            key={item.label}
            type="button"
            role="menuitem"
            className={item.danger ? "danger" : ""}
            onClick={() => {
              onClose();
              item.onClick();
            }}
          >
            <item.icon size={17} /> {item.label}
          </button>
        ))}
      </div>
    </>
  );
}
