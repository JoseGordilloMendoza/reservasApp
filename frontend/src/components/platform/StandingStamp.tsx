import { Check, Clock, Minus, Warning } from "@phosphor-icons/react";
import type { Icon } from "@phosphor-icons/react";

import { standingLabel } from "../../lib/standing";
import type { Tone } from "../../lib/standing";
import type { Standing } from "../../lib/platformTypes";
import { StatusMark } from "../StatusMark";
import type { MarkTone } from "../StatusMark";

const LOOK: Record<Tone, { icon: Icon; tone: MarkTone }> = {
  ok: { icon: Check, tone: "success" },
  soon: { icon: Clock, tone: "pending" },
  bad: { icon: Warning, tone: "danger" },
  none: { icon: Minus, tone: "muted" },
};

/** Where the business stands. The word always says it, never only the color. */
export function StandingStamp({ standing, suspended = false }: { standing: Standing; suspended?: boolean }) {
  const { text, tone } = standingLabel(standing, suspended);
  return (
    <StatusMark {...LOOK[tone]}>{text}</StatusMark>
  );
}
