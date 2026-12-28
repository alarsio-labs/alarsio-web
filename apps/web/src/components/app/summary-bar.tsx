/** The totals over a list: credit, debit and balance, or present, absent and leave (issue #468). */
export function SummaryBar({ items }: { items: readonly { label: string; value: string }[] }) {
  return (
    <dl className="ax-summary">
      {items.map((item) => (
        <div key={item.label}>
          <dt>{item.label}</dt>
          <dd>{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}
