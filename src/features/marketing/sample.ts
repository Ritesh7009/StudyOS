export type DemoLesson = {
  question?: string;
  practice?: string;
  id: string;
  title: string;
  duration: string;
  note: string;
  timestamp: string;
  code: string;
  file?: string;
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
        question: "Does Python enforce type hints at runtime?",
        title: "Functions and type hints",
        duration: "18:40",
        timestamp: "04:12",
        note: "No. Type hints help editors and type checkers catch mistakes. Python does not enforce them at runtime.",
        practice: "Add type hints to a function that formats a learner's full name.",
        file: "greetings.py",
        code: `def greet(name: str) -> str:\n    return f"Hello, {name}"\n\nprint(greet("Maya"))`,
      },
      {
        id: "py-2",
        question: "Why use a generator for a large sequence?",
        title: "Lazy generators",
        duration: "24:12",
        timestamp: "11:05",
        note: "Prefer generator expressions over list comprehensions when streaming large datasets to keep memory constant.",
        practice: "Yield even numbers from 0 to 100 and print the first three values.",
        file: "squares.py",
        code: `def squares():\n    for n in range(1000):\n        yield n * n\n\nvalues = squares()\nprint(next(values))`,
      },
      {
        id: "py-3",
        question: "What happens if reading the file raises an exception?",
        title: "Context managers",
        duration: "19:55",
        timestamp: "08:14",
        note: "The file closes when the with block ends, even if reading the file raises an exception.",
        practice: "Open a JSON file with a context manager and read a fallback key safely.",
        file: "config.py",
        code: `import json\n\nwith open("config.json") as file:\n    config = json.load(file)\n\nprint(config["name"])`,
      },
    ],
  },
  {
    title: "Module 2 — Building Reliable Web APIs",
    lessons: [
      {
        id: "py-4",
        question: "When should you validate input?",
        title: "Request validation & schema design",
        duration: "27:30",
        timestamp: "09:42",
        note: "Validate incoming payloads at the boundary before running business logic or writing to the database.",
        practice: "Add a constraint rejecting negative lesson durations in your schema.",
        file: "schemas.py",
        code: `class LessonInput(BaseModel):\n    title: str\n    duration: int = 0`,
      },
      {
        id: "py-5",
        question: "Which cases should endpoint tests cover?",
        title: "Testing endpoints and error states",
        duration: "22:18",
        timestamp: "13:20",
        note: "Cover both nominal responses and boundary failures: missing records, invalid inputs, and unauthorized access.",
        practice: "Write one assertion verifying a bad lesson payload returns status 400.",
        file: "test_api.py",
        code: `def test_missing_course_returns_404(client):\n    res = client.get("/courses/does-not-exist")\n    assert res.status_code == 404`,
      },
    ],
  },
];


export const subjects = {
  editing: "Video editing",
  photo: "Photography",
  python: "Python",
  math: "Mathematics",
};
export type Subject = keyof typeof subjects;

export function readSubject(value: string | null): Subject {
  return value === "photo" || value === "python" || value === "math"
    ? value
    : "editing";
}

export const courseNames = {
  editing: "Edit your first travel film",
  photo: "Take better landscape photos",
  python: "Python foundations",
  math: "Visual calculus & functions",
};

function tutorial(id: string, title: string, duration: string, timestamp: string,
  note: string, question: string, practice: string): DemoLesson {
  return { id, title, duration, timestamp, note, question, practice, code: "" };
}

export const courses: Record<Subject, DemoModule[]> = {
  python: DEMO_MODULES,
  editing: [
    { title: "Build a rough cut", lessons: [
      tutorial("trim", "Trim your clips", "09:20", "02:18",
        "Start on movement. Trim the still frames before the van starts rolling.",
        "Where should the opening shot begin?", "Cut the first shot down to three seconds."),
      tutorial("audio", "Blend two shots", "12:30", "06:42",
        "Let the sound of the waves start just before the cut to the coast. This is called a J-cut.",
        "How can sound lead into the next shot?", "Start the second clip’s audio half a second early."),
      tutorial("color", "Match the colors", "08:45", "03:12",
        "Balance brightness and white balance across shots before adding a warm sunset look.",
        "What should you match before adding a look?", "Match the brightness of the sky in two shots."),
    ] },
    { title: "Finish the film", lessons: [
      tutorial("sound", "Mix the sound", "07:20", "01:15",
        "Lower the background track while someone speaks so every word is clear.",
        "How can you make dialogue clearer?", "Check a voice-over on small speakers."),
      tutorial("export", "Export and review", "05:00", "02:10",
        "Watch the exported file from start to finish to catch gaps or missing audio.",
        "How do you check the final export?", "Review a 30-second export on your phone."),
    ] },
  ],
  photo: [
    { title: "Compose the shot", lessons: [
      tutorial("frame", "Frame the subject", "07:34", "02:05",
        "Place the hiker near the left third. The open space gives their gaze somewhere to go.",
        "How can placement suggest direction?", "Frame the same subject in the center and off to one side."),
      tutorial("light", "Expose for the sky", "10:15", "04:20",
        "Check the brightest clouds. If they lose all detail, lower the exposure slightly and shoot again.",
        "How can you keep detail in bright clouds?", "Take three shots at different exposures."),
      tutorial("depth", "Create depth", "06:42", "03:25",
        "Keep a little foreground in the frame. The shore, lake and distant mountains create three layers.",
        "Which layers give a landscape depth?", "Include a rock or branch close to the camera."),
    ] },
    { title: "Refine the image", lessons: [
      tutorial("crop", "Straighten the horizon", "04:12", "01:40",
        "Use a level guide while rotating the frame. Check the corners before cropping.",
        "How do you straighten a tilted shot?", "Align a lake horizon with a grid line."),
      tutorial("tones", "Adjust the tones", "08:05", "05:02",
        "Raise shadows gradually and compare with the original to keep the scene natural.",
        "How do you preserve natural shadows?", "Compare a subtle edit with the original."),
    ] },
  ],
  math: [
    { title: "Build geometric intuition", lessons: [
      tutorial("math-1", "Slope and linear functions", "11:15", "03:40",
        "Slope m tells you how steep the line rises for each step right. Change m to see how quickly y grows.",
        "What happens when the slope becomes negative?", "Evaluate f(x) = 2x + 1 at x = 3 and check the rise."),
      tutorial("math-2", "Rate of change & derivatives", "14:20", "07:10",
        "A derivative zooms in on a curve until a tiny slice looks like a straight line whose slope you can measure.",
        "What does a zero derivative tell you at a curve peak?", "Sketch where the tangent line turns flat on x² - 4x."),
      tutorial("math-3", "Area as accumulated change", "13:05", "05:22",
        "Adding thin vertical rectangles under a speed graph gives you the total distance traveled.",
        "How do thinner slices improve an area estimate?", "Sum four unit rectangles under y = x from 0 to 4."),
    ] },
  ],
};
