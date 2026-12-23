export function VegDot({
  vegType,
  jainFriendly,
}: {
  vegType: "veg" | "egg" | "nonveg";
  jainFriendly?: boolean;
}) {
  const color =
    vegType === "veg"
      ? "border-emerald-600 text-emerald-600"
      : vegType === "egg"
        ? "border-amber-500 text-amber-500"
        : "border-red-600 text-red-600";
  const dotColor =
    vegType === "veg"
      ? "bg-emerald-600"
      : vegType === "egg"
        ? "bg-amber-500"
        : "bg-red-600";

  return (
    <span className="inline-flex items-center gap-1.5">
      <span
        className={`inline-flex h-3.5 w-3.5 items-center justify-center rounded-[3px] border ${color}`}
        title={vegType}
      >
        <span className={`h-1.5 w-1.5 rounded-full ${dotColor}`} />
      </span>
      {jainFriendly && (
        <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
          Jain
        </span>
      )}
    </span>
  );
}
