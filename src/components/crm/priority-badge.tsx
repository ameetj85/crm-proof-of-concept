import { Badge } from "@/components/ui/badge";
import { priority } from "@/lib/scoring";

const VARIANT = { hot: "default", warm: "secondary", cold: "outline" } as const;

export function PriorityBadge({ score }: { score: number }) {
  const level = priority(score);
  return (
    <Badge variant={VARIANT[level]} className="tabular-nums">
      {score} {level}
    </Badge>
  );
}
