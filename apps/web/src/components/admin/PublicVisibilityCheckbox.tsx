import { useId } from 'react';

export function PublicVisibilityBadge({ visible }: { visible: boolean }) {
  return (
    <span className={`inline-flex w-fit rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
      visible ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-slate-200 bg-slate-100 text-slate-700'
    }`}>
      {visible ? 'Public' : 'Private'}
    </span>
  );
}

export function PublicVisibilityCheckbox({ checked, onChange, description }: {
  checked?: boolean;
  onChange: (value: boolean) => void;
  description: string;
}) {
  const labelId = useId();
  const descriptionId = useId();
  return (
    <label className="flex cursor-pointer items-center gap-2.5 rounded-2xl border border-emerald-900/10 bg-emerald-50/50 p-3">
      <input
        type="checkbox"
        checked={checked ?? false}
        aria-labelledby={labelId}
        aria-describedby={descriptionId}
        onChange={(event) => onChange(event.target.checked)}
        className="h-4 w-4 shrink-0 accent-emerald-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-700"
      />
      <span>
        <span id={labelId} className="block text-sm font-bold text-emerald-950">Show on the public website</span>
        <span id={descriptionId} className="block text-xs text-slate-600">
          Enable this option to make eligible published information accessible to visitors without signing in. {description}
        </span>
      </span>
    </label>
  );
}
