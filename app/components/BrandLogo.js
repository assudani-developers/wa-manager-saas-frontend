import brand from "../lib/brand";

export default function BrandLogo({ size = 36, showText = false }) {
  return (
    <span className="brand">
      <img
        className="brand-mark"
        src="/logo-mark.webp"
        alt={showText ? "" : brand.name}
        width={size}
        height={size}
      />
      {showText && (
        <span className="brand-words">
          <span>{brand.first}</span>
          <span>{brand.second}</span>
        </span>
      )}
    </span>
  );
}
