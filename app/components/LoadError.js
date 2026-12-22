import { AlertCircle } from "lucide-react";

/** Something did not load: what happened, and a button to try again. */
export default function LoadError({ text, onRetry }) {
  return (
    <div className="load-error" role="alert">
      <AlertCircle size={20} />
      <span>{text}</span>
      {onRetry && <button type="button" className="btn-secondary" onClick={onRetry}>Try again</button>}
    </div>
  );
}
