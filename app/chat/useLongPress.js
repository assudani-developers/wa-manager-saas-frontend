import { useRef } from "react";

/** Press and hold opens the menu on phones (iPhones never send a right-click event). */
export default function useLongPress(open) {
  const timer = useRef(null);
  const fired = useRef(false);
  const stop = () => clearTimeout(timer.current);
  return {
    onTouchStart: (e) => {
      const { clientX, clientY } = e.touches[0];
      fired.current = false;
      stop();
      timer.current = setTimeout(() => {
        fired.current = true;
        navigator.vibrate?.(12);
        open(clientX, clientY);
      }, 450);
    },
    onTouchMove: stop,
    onTouchCancel: stop,
    onTouchEnd: (e) => {
      stop();
      if (fired.current) e.preventDefault(); // the finger lifting is not a tap
    },
    onContextMenu: (e) => {
      e.preventDefault();
      stop();
      if (!fired.current) open(e.clientX, e.clientY);
    },
  };
}
