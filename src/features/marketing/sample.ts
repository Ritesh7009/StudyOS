type DemoLesson = {
  id: string;
  title: string;
  duration: string;
  note: string;
  timestamp: string;
  code: string;
};

type DemoModule = {
  title: string;
  lessons: DemoLesson[];
};

export const DEMO_MODULES: DemoModule[] = [
  {
    title: "Module 1 — Python Core Foundations",
    lessons: [
      {
        id: "py-1",
        title: "Functions and type hints",
        duration: "18:40",
        timestamp: "04:12",
        note: "No. Type hints help editors and type checkers catch mistakes. Python does not enforce them at runtime.",
        code: `def greet(name: str) -> str:\n    return f"Hello, {name}"\n\nprint(greet("Maya"))`,
      },
      {
        id: "py-2",
        title: "Lazy generators",
        duration: "24:12",
        timestamp: "11:05",
        note: "Prefer generator expressions over list comprehensions when streaming large datasets to keep memory constant.",
        code: `def squares():\n    for n in range(1000):\n        yield n * n\n\nvalues = squares()\nprint(next(values))`,
      },
      {
        id: "py-3",
        title: "Context managers",
        duration: "19:55",
        timestamp: "08:14",
        note: "The file closes when the with block ends, even if reading the file raises an exception.",
        code: `import json\n\nwith open("config.json") as file:\n    config = json.load(file)\n\nprint(config["name"])`,
      },
    ],
  },
  {
    title: "Module 2 — Building Reliable Web APIs",
    lessons: [
      {
        id: "py-4",
        title: "Request validation & schema design",
        duration: "27:30",
        timestamp: "09:42",
        note: "Validate incoming payloads at the boundary before running business logic or writing to the database.",
        code: `class LessonInput(BaseModel):\n    title: str\n    duration: int = 0`,
      },
      {
        id: "py-5",
        title: "Testing endpoints and error states",
        duration: "22:18",
        timestamp: "13:20",
        note: "Cover both nominal responses and boundary failures: missing records, invalid inputs, and unauthorized access.",
        code: `def test_missing_course_returns_404(client):\n    res = client.get("/courses/does-not-exist")\n    assert res.status_code == 404`,
      },
    ],
  },
];

