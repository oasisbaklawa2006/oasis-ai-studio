import { useState } from "react";
import { Input } from "@/components/ui/input";

type Props = {
  id?: string;
  label: string;
  /** Last committed value; the field keeps its own text while the user is typing. */
  value: number | null;
  onValue: (value: number | null) => void;
  className?: string;
};

/**
 * Numeric field that keeps the raw text while editing, so "1." stays "1." until the next
 * digit. Blank commits null; unparseable text commits NaN so callers can reject it.
 */
export function DecimalInput({ id, label, value, onValue, className }: Props) {
  const [text, setText] = useState(value === null || Number.isNaN(value) ? "" : String(value));
  return (
    <Input
      id={id}
      aria-label={label}
      inputMode="decimal"
      className={className}
      value={text}
      onChange={(e) => {
        const raw = e.target.value;
        setText(raw);
        onValue(raw.trim() === "" ? null : Number(raw));
      }}
    />
  );
}
