type Props = { index: number; onRemove?: (index: number) => void };

export default function RemoveColour({ index, onRemove }: Props) {
  const label = 'Remove colour ' + (index + 1);
  return (
    <button type="button" className="remove-colour" data-remove-colour={index}
      aria-label={label} title={label} onClick={onRemove && (() => onRemove(index))}>
      <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor"
        strokeWidth="1.8" strokeLinecap="round"><path d="m4 4 8 8m0-8-8 8" /></svg>
    </button>
  );
}
