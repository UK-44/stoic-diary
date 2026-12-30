"use client";

type Props = {
  value: string;
  placeholder?: string;
  autoFocus?: boolean;
  onChange: (next: string) => void;
  onEnter?: () => void;
  className?: string;
};

/**
 * 長い文は折り返して全体を見せる、1 項目分の入力欄。値に改行は含めない。
 * 同じ文字を裏に重ねて置き、その高さに入力欄を合わせる（JS で測らないので、最初の表示からずれない）。
 */
export function WrappingInput({
  value,
  placeholder,
  autoFocus,
  onChange,
  onEnter,
  className = "",
}: Props) {
  const text =
    "col-start-1 row-start-1 py-2 text-[15px] leading-7 whitespace-pre-wrap wrap-anywhere";
  return (
    <div className={`grid min-w-0 grid-cols-1 ${className}`}>
      {/* iOS の textarea は左右に 3px ずつ余白を足すため、その分だけ早めに折り返して高さ不足を防ぐ。 */}
      <div aria-hidden className={`${text} invisible pr-1.5`}>
        {value || " "}
      </div>
      <textarea
        rows={1}
        value={value}
        placeholder={placeholder}
        autoFocus={autoFocus}
        onChange={(e) => onChange(e.target.value.replace(/\s*\n\s*/g, " "))}
        onKeyDown={(e) => {
          // IME 変換確定の Enter（composition 中）では何もしない。
          if (e.key === "Enter" && !e.nativeEvent.isComposing) {
            e.preventDefault();
            onEnter?.();
          }
        }}
        className={`${text} w-full resize-none overflow-hidden bg-transparent outline-none placeholder:text-zinc-600`}
      />
    </div>
  );
}
