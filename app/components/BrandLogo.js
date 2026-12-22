import brand from "../lib/brand";

export default function BrandLogo({ size = 36, showText = false }) {
  return (
    <span className="brand">
      <img
        className="brand-mark"
        src="/mark.webp"
        alt={showText ? "" : brand.name}
        width={size}
        height={size}
        style={{ borderRadius: Math.round(size * 0.26) }}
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
