import { Check, Checks, Clock, HourglassLow, UserMinus, X } from "@phosphor-icons/react";
import type { Icon } from "@phosphor-icons/react";

import { STATUS_LABEL } from "../lib/status";
import type { BookingStatus } from "../lib/types";
import { StatusMark } from "./StatusMark";
import type { MarkTone } from "./StatusMark";

const LOOK: Record<BookingStatus, { icon: Icon; tone: MarkTone }> = {
  pending: { icon: Clock, tone: "pending" },
  confirmed: { icon: Check, tone: "success" },
  completed: { icon: Checks, tone: "ink" },
  cancelled: { icon: X, tone: "danger" },
  expired: { icon: HourglassLow, tone: "danger" },
  no_show: { icon: UserMinus, tone: "danger" },
};

interface Props {
  status: BookingStatus;
  size?: "sm" | "lg";
  /** Other words for the same state, when there is room for more than one. */
  label?: string;
}

/** The state of a booking. Never relies on color alone: the word is always there, and each state has its icon. */
export function StatusBadge({ status, size, label }: Props) {
  return (
    <StatusMark {...LOOK[status]} size={size}>
      {label ?? STATUS_LABEL[status]}
    </StatusMark>
  );
}
