from typing import Annotated, Literal
from pydantic import BaseModel, Field, StringConstraints

Note = Annotated[str, StringConstraints(pattern=r"^[A-G][#b]?[0-8]$")]
Label = Annotated[str, StringConstraints(min_length=1, max_length=40)]
Fret = Annotated[int, Field(ge=0, le=36)]


class Block(BaseModel):
    kind: Literal["chord", "lyric", "tab", "instruction", "legend", "pattern"]
    text: str = Field(default="", max_length=40000)
    chord: str = Field(default="", max_length=40)
    beats: float = Field(default=4, ge=0.25, le=32)
    sustain_beats: float | None = Field(default=None, ge=0.125, le=8)
    move_beats: float | None = Field(default=None, ge=0.0625, le=4)
    down_move_beats: float | None = Field(default=None, ge=0.0625, le=4)


class Section(BaseModel):
    name: Label
    bpm: int = Field(default=100, ge=30, le=300)
    pattern: str = Field(default="D", max_length=64, pattern=r"^[DUx1-6 -]*$")
    blocks: list[Block] = Field(max_length=400)


class TabScore(BaseModel):
    version: Literal[1]
    tuning: list[Note] = Field(min_length=6, max_length=6)
    capo: int = Field(ge=0, le=24)
    key: Annotated[str, StringConstraints(pattern=r"^(?:[A-G][#b]?(?:m| major| minor)?)?$")]
    voicings: dict[Label, list[Fret | None]] = Field(max_length=100)
    sections: list[Section] = Field(min_length=1, max_length=50)

    def model_post_init(self, __context):
        if any(len(frets) != 6 for frets in self.voicings.values()):
            raise ValueError("Use six strings in each chord voicing")
        if sum(len(block.text) + len(block.chord) + 12
               for section in self.sections for block in section.blocks) > 60000:
            raise ValueError("Structured tab is too large")
