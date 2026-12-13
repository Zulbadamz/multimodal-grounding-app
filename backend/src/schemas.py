from typing import Literal

from pydantic import BaseModel, Field, field_validator


class GroundedBox(BaseModel):
    """A box on the [0, 1000] scale, ordered [ymin, xmin, ymax, xmax]."""

    type: Literal["box"] = "box"
    label: str = Field(min_length=1, max_length=120)
    box_2d: tuple[float, float, float, float]
    severity: Literal["LOW", "MED", "HIGH"] = "MED"

    @field_validator("severity", mode="before")
    @classmethod
    def normalise_severity(cls, v: object) -> str:
        s = str(v).strip().upper()
        return {"MEDIUM": "MED", "MODERATE": "MED", "CRITICAL": "HIGH"}.get(
            s, s if s in {"LOW", "MED", "HIGH"} else "MED"
        )

    @field_validator("box_2d")
    @classmethod
    def clamp(cls, v: tuple[float, float, float, float]) -> tuple[float, ...]:
        # Models overshoot the edge slightly; clamp rather than lose the box.
        y0, x0, y1, x1 = (min(1000.0, max(0.0, n)) for n in v)
        if not (y0 < y1 and x0 < x1):
            raise ValueError("box must satisfy ymin < ymax and xmin < xmax")
        return y0, x0, y1, x1


class StreamEvent(BaseModel):
    event: Literal["transcription", "text", "box", "metrics", "done", "error"]
    data: dict
