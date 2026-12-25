// Pilihan berdampingan (mis. Me / Anti, Bills / Contracts). Gaya di styles/components.css (.seg)
export default function Segmented({ aOptions, sValue, onChange, sLabel }) {
  return (
    <div className="seg" role="group" aria-label={sLabel}>
      {aOptions.map(([k, s]) => (
        <button key={k} type="button" onClick={() => onChange(k)} aria-pressed={sValue === k}>
          {s}
        </button>
      ))}
    </div>
  )
}
