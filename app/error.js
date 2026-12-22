"use client";

import { useEffect } from "react";
import Link from "next/link";

/** Shown when a screen breaks. The menu stays, so the rest of the app can still be used. */
export default function ScreenError({ error, reset }) {
  useEffect(() => console.error(error), [error]);
  return (
    <div className="page-container screen-message">
      <h1>This page stopped working</h1>
      <p>Your data is safe. Open the page again, or go back to the overview.</p>
      <div>
        <button type="button" className="btn-primary" onClick={reset}>Open again</button>
        <Link href="/dashboard" className="btn-secondary">Go to overview</Link>
      </div>
    </div>
  );
}
