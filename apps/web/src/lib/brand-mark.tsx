// The Alarsio "A" with its orange tick (docs/DESIGN.md). The ink follows the text colour.
// The app icons in apps/mobile/assets/brand/ use the same paths.

const INK =
  "M878 560H1053L1217 897L1144 949L966 586L788 949L715 897ZM966 664L1115 969L1040 1022L966 871L892 1022L817 969ZM698 928L966 1118V1236L731 1068L584 1371H482ZM744 1121L820 1175L723 1371H622ZM1188 1121L1310 1371H1209L1112 1175ZM1291 1047L1449 1371H1349L1216 1100Z";

export function BrandMark({ size, className }: { size?: number; className?: string }) {
  return (
    <svg className={className} width={size} height={size && (size * 811) / 967} viewBox="482 560 967 811" aria-hidden="true">
      <path fill="currentColor" d={INK} />
      <path fill="#DA5D25" d="M966 1118L1328 861V978L966 1236Z" />
    </svg>
  );
}
