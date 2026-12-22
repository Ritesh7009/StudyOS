import uuid
from datetime import datetime, timezone

from sqlalchemy import (
    JSON,
    Boolean,
    Date,
    DateTime,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
    Uuid,
)
from sqlalchemy.orm import DeclarativeBase, relationship
from sqlalchemy.orm import mapped_column as col


def now():
    return datetime.now(timezone.utc)


def fk(table, optional=False, delete="CASCADE"):
    return col(
        Uuid, ForeignKey(table + ".id", ondelete=delete), index=True, nullable=optional
    )


def string(default=""):
    return col(Text, nullable=False, default=default)


def flag(default=False):
    return col(Boolean, nullable=False, default=default)


def number(default=0):
    return col(Integer, nullable=False, default=default)


class Base(DeclarativeBase):
    id = col(Uuid, primary_key=True, default=uuid.uuid4)
    created_at = col(DateTime(timezone=True), default=now, nullable=False)
    updated_at = col(DateTime(timezone=True), default=now, onupdate=now, nullable=False)


class User(Base):
    __tablename__ = "users"
    email = col(String(320), unique=True, nullable=False)
    name = string()
    password_hash = string()
    demo = flag()


class Owned(Base):
    __abstract__ = True
    user_id = fk("users")


class SessionToken(Owned):
    __tablename__ = "refresh_sessions"
    digest = col(String(64), unique=True, nullable=False)
    expires = col(DateTime(timezone=True), nullable=False, index=True)


class Preferences(Owned):
    __tablename__ = "user_preferences"
    __table_args__ = (UniqueConstraint("user_id"),)
    daily = number(45)
    days = col(JSON, default=lambda: [1, 2, 3, 4, 5])
    auto_complete = flag()
    auto_next = flag()
    theme = string("dark")


class Category(Owned):
    __tablename__ = "course_categories"
    __table_args__ = (UniqueConstraint("user_id", "title"),)
    title = string()


class Course(Owned):
    __tablename__ = "courses"
    title = string()
    description = string()
    objectives = string()
    prerequisites = string()
    difficulty = string("Beginner")
    tags = string()
    cover = string("Alpine")
    category_id = fk("course_categories", True, "SET NULL")
    category = relationship(Category, lazy="joined")
    archived = flag()
    deadline = col(Date)
    version = number(1)
    accessed = col(DateTime(timezone=True), index=True)
    modules = relationship("Module", order_by="Module.position", passive_deletes="all")


class Module(Owned):
    __tablename__ = "course_modules"
    course_id = fk("courses")
    title = string()
    position = number()
    lessons = relationship("Lesson", order_by="Lesson.position", passive_deletes="all")
    __table_args__ = (
        UniqueConstraint(
            "course_id", "position", deferrable=True, initially="DEFERRED"
        ),
    )


class Video(Base):
    __tablename__ = "youtube_videos"
    video_id = col(String(11), unique=True, nullable=False)
    title = string()
    creator = string()
    thumbnail = string()
    duration = number()
    embeddable = flag(True)
    fetched = col(DateTime(timezone=True), index=True)


class Lesson(Owned):
    __tablename__ = "lessons"
    module_id = fk("course_modules")
    position = number()
    title = string()
    description = string()
    objectives = string()
    difficulty = string()
    kind = string()
    url = string()
    video_ref = fk("youtube_videos", True, "SET NULL")
    video = relationship(Video, lazy="joined")
    duration = number()
    creator = string()
    start = number()
    end = number()
    required = flag(True)
    progress = relationship(
        "Progress", uselist=False, lazy="joined", passive_deletes="all"
    )
    __table_args__ = (
        UniqueConstraint(
            "module_id", "position", deferrable=True, initially="DEFERRED"
        ),
    )


class Progress(Owned):
    __tablename__ = "lesson_progress"
    __table_args__ = (UniqueConstraint("lesson_id"),)
    lesson_id = fk("lessons")
    seconds = number()
    completed = col(DateTime(timezone=True))
    ended = flag()
    accessed = col(DateTime(timezone=True), default=now)


class Path(Owned):
    __tablename__ = "learning_paths"
    title = string()
    prerequisites = string()
    milestones = string()
    deadline = col(Date)
    entries = relationship(
        "PathEntry",
        order_by="PathEntry.position",
        lazy="selectin",
        passive_deletes="all",
    )


class PathEntry(Base):
    __tablename__ = "learning_path_courses"
    __table_args__ = (
        UniqueConstraint("path_id", "course_id"),
        UniqueConstraint("path_id", "position"),
    )
    path_id = fk("learning_paths")
    course_id = fk("courses")
    position = number()


class Note(Owned):
    __tablename__ = "notes"
    lesson_id = fk("lessons", True)
    title = string()
    body = string()
    tags = string()
    pinned = flag()


class Bookmark(Owned):
    __tablename__ = "bookmarks"
    __table_args__ = (UniqueConstraint("user_id", "lesson_id"),)
    lesson_id = fk("lessons")
    title = string()


class Collection(Owned):
    __tablename__ = "resource_collections"
    __table_args__ = (UniqueConstraint("user_id", "title"),)
    title = string()


class Resource(Owned):
    __tablename__ = "resources"
    __table_args__ = (UniqueConstraint("user_id", "url"),)
    title = string()
    url = string()
    description = string()
    tags = string()
    kind = string()
    collection_id = fk("resource_collections", True, "SET NULL")
    collection = relationship(Collection, lazy="joined")
    links = relationship("Link", lazy="selectin", passive_deletes="all")


class Link(Base):
    __tablename__ = "lesson_resources"
    __table_args__ = (UniqueConstraint("lesson_id", "resource_id"),)
    lesson_id = fk("lessons")
    resource_id = fk("resources")


class Plan(Owned):
    __tablename__ = "study_plans"
    title = string()
    course_id = fk("courses", True)
    deadline = col(Date)


class Task(Owned):
    __tablename__ = "study_tasks"
    title = string()
    plan_id = fk("study_plans", True)
    lesson_id = fk("lessons", True)
    date = col(Date, index=True)
    minutes = number()
    done = flag()
    kind = string()


class Study(Owned):
    __tablename__ = "study_sessions"
    lesson_id = fk("lessons", True, "SET NULL")
    seconds = number()
    date = col(Date, index=True, nullable=False)


class Practice(Owned):
    __tablename__ = "practice_tasks"
    module_id = fk("course_modules", True)
    lesson_id = fk("lessons", True)
    title = string()
    kind = string()
    explanation = string()
    done = flag()


class Attempt(Owned):
    __tablename__ = "practice_attempts"
    practice_id = fk("practice_tasks")
    answer = string()


class Receipt(Owned):
    __tablename__ = "import_receipts"
    __table_args__ = (UniqueConstraint("user_id", "key"),)
    key = col(Uuid, nullable=False)
    course_id = fk("courses")
    count = number()
