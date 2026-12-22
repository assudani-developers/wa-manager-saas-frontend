"use client";

import { useEffect, useState } from "react";
import { useRouter, usePathname } from "next/navigation";
import { isMasterUser } from "../lib/session";

const PUBLIC_PAGES = ["/login", "/privacy"];

export default function AuthGuard({ children }) {
  const router = useRouter();
  const pathname = usePathname();
  const isPublic = PUBLIC_PAGES.includes(pathname);
  const [allowedPath, setAllowedPath] = useState(null);

  useEffect(() => {
    if (isPublic) return;
    if (!localStorage.getItem("token")) {
      router.replace("/login");
    } else if (pathname === "/users" && !isMasterUser()) {
      router.replace("/chat");
    } else {
      setAllowedPath(pathname);
    }
  }, [isPublic, pathname, router]);

  // Checked per page, so a protected page never flashes before the redirect
  if (!isPublic && allowedPath !== pathname) return null;
  return <>{children}</>;
}
