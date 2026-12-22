from datetime import date
from typing import Annotated, Literal
from uuid import UUID

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    HttpUrl,
    TypeAdapter,
    model_validator,
)

Title = Annotated[str, Field(min_length=1, max_length=400, pattern=r"\S")]
Seconds = Annotated[int, Field(ge=0, le=31536000)]


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid", str_max_length=100000)


class CourseData(Input):
    title: Title
    description: str = ""
    objectives: str = ""
    prerequisites: str = ""
    difficulty: str = "Beginner"
    tags: str = ""
    category: str = Field("", max_length=100)
    cover: Literal["Alpine", "Forest", "Dusk", "Slate"] = "Alpine"
    archived: bool = False
    deadline: date | None = None


class Named(Input):
    title: Title


class LessonData(Input):
    title: str = Field("", max_length=400)
    kind: Literal[
        "YouTube",
        "Text",
        "Article",
        "Documentation",
        "GitHub",
        "PDF",
        "Assignment",
        "Quiz",
        "External",
    ] = "Text"
    description: str = ""
    difficulty: str = ""
    objectives: str = ""
    url: str = ""
    duration: Seconds = 0
    start: Seconds = 0
    end: Seconds = 0
    creator: str = ""
    required: bool = True

    @model_validator(mode="after")
    def valid(self):
        if self.end and self.end <= self.start:
            raise ValueError("End must be after start")
        if self.url:
            TypeAdapter(HttpUrl).validate_python(self.url)
        if self.kind == "YouTube":
            from app.integrations.youtube.client import parse

            self.url = "https://www.youtube.com/watch?v=" + parse(self.url)
        elif not self.title.strip():
            raise ValueError("Title required")
        elif self.kind not in ("Text", "Assignment", "Quiz") and not self.url:
            raise ValueError("URL required")
        return self


class Order(Input):
    ids: list[UUID]
    version: int | None = None


class Outline(Input):
    modules: dict[UUID, list[UUID]]
    version: int
    remove: list[UUID] = []


class Move(Order):
    module_id: UUID
    index: int = Field(ge=0)


class SharedResource(Named):
    kind: Title
    url: HttpUrl


class SharedLesson(LessonData):
    resources: list[SharedResource] = []


class SharedModule(Named):
    lessons: list[SharedLesson]


class Shared(Input):
    version: Literal[1]
    course: CourseData
    modules: list[SharedModule]
