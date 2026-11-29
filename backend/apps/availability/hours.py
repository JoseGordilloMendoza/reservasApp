"""When a business is open, for its public page: the weekly hours of its active resources together."""

from collections import defaultdict
from collections.abc import Iterable

from .models import AvailabilityRule

DAY_MINUTES = 24 * 60


def _minutes(value) -> int:
    return value.hour * 60 + value.minute


def _clock(minutes: int) -> str:
    """`HH:MM`; the end of the day is written `24:00`, so a window that runs until midnight reads as such."""
    return f"{minutes // 60:02d}:{minutes % 60:02d}"


def merge(windows: Iterable[tuple[int, int]]) -> list[tuple[int, int]]:
    """Joins windows that overlap or touch: 8-12 and 11-14 become 8-14, 8-12 and 12-14 become 8-14."""
    merged: list[tuple[int, int]] = []
    for start, end in sorted(windows):
        if merged and start <= merged[-1][1]:
            merged[-1] = (merged[-1][0], max(merged[-1][1], end))
        else:
            merged.append((start, end))
    return merged


def opening_hours(resources) -> list[dict]:
    """Seven days, Monday first, each with its open windows in local time.

    A business is open when any of its active resources is: two courts with different hours make
    one longer day. A day with no windows is a day it is closed.
    """
    by_day: dict[int, list[tuple[int, int]]] = defaultdict(list)
    ids = [resource.pk for resource in resources]
    if ids:
        for rule in AvailabilityRule.objects.filter(resource_id__in=ids).only(
            "weekday", "start_time", "end_time"
        ):
            end = _minutes(rule.end_time) or DAY_MINUTES
            by_day[rule.weekday].append((_minutes(rule.start_time), end))

    return [
        {
            "weekday": weekday,
            "windows": [
                {"opens": _clock(start), "closes": _clock(end)} for start, end in merge(by_day[weekday])
            ],
        }
        for weekday in range(7)
    ]
