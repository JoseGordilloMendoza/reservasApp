/** Turns while something is on its way. Decorative: the words beside it say what. */
export function Spinner({ size = 18 }: { size?: number }) {
  return (
    <span
      aria-hidden="true"
      style={{ width: size, height: size }}
      className="spinner inline-block shrink-0 rounded-full border-2 border-current border-r-transparent"
    />
  );
}
