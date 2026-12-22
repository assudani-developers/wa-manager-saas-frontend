import Link from "next/link";

export default function NotFound() {
  return (
    <div className="page-container screen-message">
      <h1>This page does not exist</h1>
      <p>The link may be old, or the page was moved.</p>
      <div>
        <Link href="/dashboard" className="btn-primary">Go to overview</Link>
      </div>
    </div>
  );
}
