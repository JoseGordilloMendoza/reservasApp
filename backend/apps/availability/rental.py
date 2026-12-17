"""Booking by time (D135, RN-105 to RN-111): blocks, rates by time band and the gap rule.

A rental is booked as a start and an end on the block grid of each opening window. Prices come
from the service's rates, minute by minute, so a booking that crosses from day to night pays each
part at its own rate.
"""

from dataclasses import dataclass
from datetime import datetime, time, timedelta
from decimal import ROUND_HALF_UP, Decimal

from django.utils import timezone

from .slots import Slot, booking_context, merge_intervals

CENTS = Decimal("0.01")


@dataclass(frozen=True)
class RentalEnd:
    ends_at: datetime
    price: Decimal | None


@dataclass(frozen=True)
class RentalStart:
    starts_at: datetime
    ends: tuple[RentalEnd, ...]


@dataclass(frozen=True)
class DayBlock:
    starts_at: datetime
    ends_at: datetime
    # "free", "taken" (a booking or a block: never who) or "unavailable" (too soon, or past).
    state: str
    price: Decimal | None = None


# --- prices ----------------------------------------------------------------


class RentalPricing:
    """The price per hour of every minute of a rental, from its rates or its base price (RN-107)."""

    def __init__(self, service, tz, rates=None):
        self.base = service.reference_price
        self.tz = tz
        self.rates = list(service.rates.all()) if rates is None else list(rates)
        self._per_minute = {}

    def _hourly(self, local):
        key = (local.weekday(), local.hour, local.minute)
        if key not in self._per_minute:
            moment = local.time()
            price = self.base
            for rate in self.rates:
                ends = rate.ends_at if rate.ends_at != time.min else None
                if local.weekday() in rate.weekdays and rate.starts_at <= moment and (ends is None or moment < ends):
                    price = rate.price_per_hour
                    break
            self._per_minute[key] = price
        return self._per_minute[key]

    def price(self, starts_at, ends_at):
        """The total for a booking, or None if some part of it has no price."""
        total = Decimal(0)
        moment = starts_at
        while moment < ends_at:
            hourly = self._hourly(moment.astimezone(self.tz))
            if hourly is None:
                return None
            total += hourly
            moment += timedelta(minutes=1)
        return (total / 60).quantize(CENTS, rounding=ROUND_HALF_UP)


def rental_price(service, starts_at, ends_at, tz):
    return RentalPricing(service, tz).price(starts_at, ends_at)


# --- what can be booked ----------------------------------------------------


def _free_runs(merged_windows, busy):
    """The open time not taken by anything, as (start, end) pairs."""
    runs = []
    for w_start, w_end in merged_windows:
        cursor = w_start
        for b_start, b_end in busy:
            if b_end <= cursor or b_start >= w_end:
                continue
            if b_start > cursor:
                runs.append((cursor, b_start))
            cursor = max(cursor, b_end)
        if cursor < w_end:
            runs.append((cursor, w_end))
    return runs


def _ceil_to_grid(moment, origin, block):
    if moment <= origin:
        return origin
    steps = -(-(moment - origin) // block)
    return origin + steps * block


def _floor_to_grid(moment, origin, block):
    return origin + ((moment - origin) // block) * block


def build_rental_options(
    *, windows, bookings, blocks, block, shortest, longest, buffer, start_from, start_before, avoid_gaps, pricing=None
):
    """Pure calculation of every start a customer may pick and where each may end.

    Starts follow the block grid of each opening window (RN-106). With `avoid_gaps`, a booking is
    offered only if the free time it leaves before and after it is zero or reaches `shortest`
    (RN-108); time already gone, or too soon to book, is not a gap.
    """
    merged = merge_intervals(windows)
    busy = merge_intervals([(s - buffer, e + buffer) for s, e in bookings] + list(blocks))
    runs = _free_runs(merged, busy)
    seen = set()
    options = []

    for window_start, window_end in sorted(windows):
        start = window_start
        while start < window_end and start < start_before:
            if start >= start_from and start not in seen:
                seen.add(start)
                run = next((r for r in runs if r[0] <= start < r[1]), None)
                if run is not None:
                    ends = _ends_for(
                        start, run, window_start, block, shortest, longest, start_from, avoid_gaps, pricing
                    )
                    if ends:
                        options.append(RentalStart(start, tuple(ends)))
            start += block

    return sorted(options, key=lambda option: option.starts_at)


def _ends_for(start, run, origin, block, shortest, longest, start_from, avoid_gaps, pricing):
    run_start, run_end = run
    if avoid_gaps:
        usable_from = _ceil_to_grid(max(run_start, start_from), origin, block)
        before = start - usable_from
        if before and before < shortest:
            return []
        usable_until = _floor_to_grid(run_end, origin, block)

    ends = []
    length = shortest
    while length <= longest:
        end = start + length
        if end > run_end:
            break
        after_ok = True
        if avoid_gaps:
            after = usable_until - end
            after_ok = after <= timedelta(0) or after >= shortest
        if after_ok:
            ends.append(RentalEnd(end, pricing.price(start, end) if pricing else None))
        length += block
    return ends


def _rental_limits(service, *, block_minutes_override=None, force_blocks=False):
    block_mins = block_minutes_override or service.block_minutes or 30
    block = timedelta(minutes=block_mins)
    if force_blocks:
        shortest = block
        longest = timedelta(minutes=max(service.max_duration_minutes or 480, block_mins))
    else:
        shortest = timedelta(minutes=service.duration_minutes)
        longest = timedelta(minutes=service.max_duration_minutes or service.duration_minutes)
    return block, shortest, longest


def rental_options(
    resource, service, from_date, to_date=None, *, now=None, with_prices=True, block_minutes_override=None, force_blocks=False
):
    to_date = to_date or from_date
    context = booking_context(resource, service, from_date, to_date, now=now)
    if context is None:
        return []
    block, shortest, longest = _rental_limits(
        service, block_minutes_override=block_minutes_override, force_blocks=force_blocks
    )
    return build_rental_options(
        windows=context.windows,
        bookings=context.bookings,
        blocks=context.blocks,
        block=block,
        shortest=shortest,
        longest=longest,
        buffer=context.buffer,
        start_from=context.start_from,
        start_before=context.start_before,
        avoid_gaps=False if force_blocks else context.config["rental_gaps"] == "avoid",
        pricing=RentalPricing(service, context.tz) if with_prices else None,
    )


def rental_slots(resource, service, from_date, to_date=None, *, now=None, block_minutes_override=None, force_blocks=False):
    """The shortest booking at every start, so a list of days and times works for rentals too."""
    return [
        Slot(option.starts_at, option.ends[0].ends_at)
        for option in rental_options(
            resource,
            service,
            from_date,
            to_date,
            now=now,
            with_prices=False,
            block_minutes_override=block_minutes_override,
            force_blocks=force_blocks,
        )
    ]


def rental_day(resource, service, day, *, now=None, block_minutes_override=None, force_blocks=False):
    """One day of a rental as the customer sees it (RN-109): its blocks, and what can be booked.

    Returns (blocks, starts). Blocks are those starting on that local day.
    """
    now = now or timezone.now()
    context = booking_context(resource, service, day, day, now=now)
    if context is None:
        return [], []
    block, shortest, longest = _rental_limits(
        service, block_minutes_override=block_minutes_override, force_blocks=force_blocks
    )
    pricing = RentalPricing(service, context.tz)
    starts = build_rental_options(
        windows=context.windows,
        bookings=context.bookings,
        blocks=context.blocks,
        block=block,
        shortest=shortest,
        longest=longest,
        buffer=context.buffer,
        start_from=context.start_from,
        start_before=context.start_before,
        avoid_gaps=False if force_blocks else context.config["rental_gaps"] == "avoid",
        pricing=pricing,
    )

    taken = merge_intervals(
        [(s - context.buffer, e + context.buffer) for s, e in context.bookings] + list(context.blocks)
    )
    blocks, seen = [], set()
    for window_start, window_end in sorted(context.windows):
        moment = window_start
        while moment + block <= window_end:
            end = moment + block
            if moment.astimezone(context.tz).date() == day and moment not in seen:
                seen.add(moment)
                if any(s < end and e > moment for s, e in taken):
                    state = "taken"
                elif moment < context.start_from:
                    state = "unavailable"
                else:
                    state = "free"
                price = pricing.price(moment, end) if state == "free" else None
                blocks.append(DayBlock(moment, end, state, price))
            moment = end
    return sorted(blocks, key=lambda b: b.starts_at), starts
