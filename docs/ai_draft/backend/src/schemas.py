from typing import Literal

from pydantic import BaseModel, Field, model_validator


class BoundingBox(BaseModel):
    label: str = Field(min_length=1, max_length=120)
    ymin: float = Field(ge=0, le=1000)
    xmin: float = Field(ge=0, le=1000)
    ymax: float = Field(ge=0, le=1000)
    xmax: float = Field(ge=0, le=1000)
    severity: Literal["LOW", "MED", "HIGH"]

    @model_validator(mode="after")
    def ordered(self) -> "BoundingBox":
        if self.ymax <= self.ymin or self.xmax <= self.xmin:
            raise ValueError("degenerate box")
        return self
