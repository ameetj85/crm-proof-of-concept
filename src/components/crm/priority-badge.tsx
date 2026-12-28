import { Hint } from "@/components/crm/hint";
import { Badge } from "@/components/ui/badge";
import { priority, PRIORITY_HINT } from "@/lib/scoring";

const VARIANT = { hot: "default", warm: "secondary", cold: "outline" } as const;

export function PriorityBadge({ score }: { score: number }) {
  const level = priority(score);
  return (
    <Hint hint={PRIORITY_HINT}>
      <Badge variant={VARIANT[level]} className="tabular-nums">
        {score} {level}
      </Badge>
    </Hint>
  );
}
