'use client';
import { useId, useState } from 'react';

/** Chip-style tag input: Enter or comma adds, Backspace on empty removes the last, max 10 (server rule). */
export function TagInput({ value, onChange, max = 10 }: { value: string[]; onChange: (tags: string[]) => void; max?: number }) {
  const [text, setText] = useState('');
  const id = useId();
  const add = (raw: string) => {
    const t = raw.trim().replace(/^#/, '').slice(0, 40);
    if (!t || value.length >= max || value.some((v) => v.toLowerCase() === t.toLowerCase())) return;
    onChange([...value, t]);
  };
  return (
    <div className="lefa-field">
      <label className="lefa-field__label" htmlFor={id}>태그</label>
      <div className="tag-input">
        {value.map((t) => (
          <span key={t} className="tag-input__chip">
            #{t}
            <button type="button" aria-label={`${t} 태그 삭제`} onClick={() => onChange(value.filter((v) => v !== t))}>×</button>
          </span>
        ))}
        <input id={id} className="tag-input__field" value={text} maxLength={40} disabled={value.length >= max}
          placeholder={value.length >= max ? '태그는 10개까지' : '입력 후 Enter'}
          onChange={(e) => {
            const v = e.target.value;
            if (v.includes(',')) { v.split(',').slice(0, -1).forEach(add); setText(v.split(',').pop() ?? ''); } else setText(v);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') { e.preventDefault(); add(text); setText(''); }
            if (e.key === 'Backspace' && !text && value.length) onChange(value.slice(0, -1));
          }}
          onBlur={() => { if (text.trim()) { add(text); setText(''); } }} />
      </div>
      <span className="lefa-field__hint">작품을 찾기 쉽게 하는 단어. 한글도 돼요. (최대 {max}개)</span>
    </div>
  );
}
