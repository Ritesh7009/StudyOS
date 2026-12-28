export type TemplateCategory =
  | "Technology"
  | "Creative skills"
  | "Languages"
  | "Academics"
  | "Exam preparation";

export type RoadmapTemplate = {
  title: string;
  category?: TemplateCategory;
  prerequisite: string;
  stages: [topic: string, objective: string, milestone: string][];
};

export const templates: RoadmapTemplate[] = [
  {
    title: "DSA with Python",
    category: "Technology",
    prerequisite: "Python functions, lists and dictionaries",
    stages: [
      [
        "Arrays and hashing",
        "Compare lookup costs and memory use.",
        "Solve two-sum and explain both approaches",
      ],
      [
        "Pointers and windows",
        "Maintain an invariant while scanning strings.",
        "Find the longest substring without repeats",
      ],
      [
        "Trees and graphs",
        "Choose BFS or DFS for reachability.",
        "Build a shortest-path maze solver",
      ],
      [
        "Dynamic programming",
        "Derive a state transition and base cases.",
        "Implement and benchmark coin change",
      ],
    ],
  },
  {
    title: "Full-stack Python and FastAPI",
    category: "Technology",
    prerequisite: "Basic Python and HTML",
    stages: [
      [
        "HTTP contracts",
        "Model inputs and validation errors.",
        "Publish a typed task API",
      ],
      [
        "Persistence",
        "Design tables, indexes and migrations.",
        "Persist tasks with SQLite",
      ],
      [
        "Browser client",
        "Handle loading, edits and recoverable errors.",
        "Build a searchable task list",
      ],
      [
        "Integration",
        "Test authorization and failure cases.",
        "Demonstrate a complete tested workflow",
      ],
    ],
  },
  {
    title: "Java and Spring Boot",
    category: "Technology",
    prerequisite: "Basic object-oriented programming",
    stages: [
      [
        "Java collections",
        "Choose types for a small domain.",
        "Implement an inventory model",
      ],
      [
        "Dependency injection",
        "Separate controllers, services and repositories.",
        "Wire a Spring Boot service",
      ],
      [
        "JPA transactions",
        "Map relationships and handle concurrent edits.",
        "Test a stock reservation",
      ],
      [
        "API quality",
        "Validate requests and return useful errors.",
        "Write controller and repository tests",
      ],
    ],
  },
  {
    title: "Frontend Development",
    category: "Technology",
    prerequisite: "Familiarity with a browser and text editor",
    stages: [
      [
        "Semantic HTML",
        "Build a keyboard-friendly document structure.",
        "Publish an accessible article",
      ],
      [
        "Responsive CSS",
        "Use grid, type scales and flexible images.",
        "Test a layout at three widths",
      ],
      [
        "JavaScript and data",
        "Handle asynchronous UI states.",
        "Build a searchable reading list",
      ],
      [
        "Component design",
        "Separate state, events and rendering.",
        "Ship a tested component library",
      ],
    ],
  },
  {
    title: "Machine Learning Fundamentals",
    category: "Technology",
    prerequisite: "Python, basic statistics and linear algebra",
    stages: [
      [
        "Data quality",
        "Check missing values and leakage.",
        "Document a train and test split",
      ],
      [
        "Regression",
        "Choose a baseline and error metric.",
        "Compare a linear model to the baseline",
      ],
      [
        "Classification",
        "Interpret precision, recall and thresholds.",
        "Explain a confusion matrix",
      ],
      [
        "Generalization",
        "Use cross-validation to compare models.",
        "Write a model evaluation report",
      ],
    ],
  },
  {
    title: "DevOps",
    category: "Technology",
    prerequisite: "Shell commands and Git",
    stages: [
      [
        "Linux and networking",
        "Trace a request through a process and port.",
        "Document a service startup",
      ],
      [
        "Containers",
        "Package a reproducible runtime.",
        "Build and run a local image",
      ],
      [
        "Delivery pipelines",
        "Gate releases on test results.",
        "Automate a build and smoke test",
      ],
      [
        "Operations",
        "Use metrics to diagnose a failure.",
        "Rehearse rollback and write a runbook",
      ],
    ],
  },
  {
    title: "System Design",
    category: "Technology",
    prerequisite: "HTTP, SQL and basic networking",
    stages: [
      [
        "Requirements",
        "Estimate workload and latency targets.",
        "Write a capacity estimate",
      ],
      [
        "Storage",
        "Compare indexes, replicas and partition keys.",
        "Design a storage schema",
      ],
      [
        "Scale",
        "Identify hot paths and cache invalidation needs.",
        "Diagram a read-heavy service",
      ],
      [
        "Reliability",
        "Reason about retries and consistency.",
        "Walk through a regional failure",
      ],
    ],
  },
  {
    title: "Computer Science Interview Preparation",
    category: "Exam preparation",
    prerequisite: "Comfort with one programming language",
    stages: [
      [
        "Problem solving",
        "Communicate complexity and edge cases.",
        "Complete a timed algorithm mock",
      ],
      [
        "Operating systems",
        "Explain threads, synchronization and memory.",
        "Trace a concurrency example",
      ],
      [
        "Databases and networking",
        "Reason about indexes, transactions and HTTP.",
        "Explain a request end to end",
      ],
      [
        "Mock interview",
        "Combine technical and project explanations.",
        "Review a mock and schedule weak topics",
      ],
    ],
  },
  {
    title: "Video editing",
    category: "Creative skills",
    prerequisite: "Any editing app and a few short video clips",
    stages: [
      [
        "Ingest & assembly",
        "Organize clips, audio, and music into a clean rough cut.",
        "Assemble a 60-second story sequence",
      ],
      [
        "Pacing & audio cuts",
        "Use J-cuts, L-cuts, and trim pauses to match rhythm.",
        "Tighten dialogue and transition audio smoothly",
      ],
      [
        "Color & titles",
        "Match exposure and white balance across shots before grading.",
        "Export one cohesive graded reel with clean titles",
      ],
      [
        "Publish & critique",
        "Review playback on phone and desktop speakers.",
        "Finish and archive your first travel or story film",
      ],
    ],
  },
  {
    title: "Photography",
    category: "Creative skills",
    prerequisite: "A smartphone or camera with manual controls",
    stages: [
      [
        "Exposure triangle",
        "Balance shutter speed, aperture, and ISO in changing light.",
        "Capture three properly exposed scenes manually",
      ],
      [
        "Composition",
        "Apply rule of thirds, leading lines, and clean foregrounds.",
        "Shoot a 10-photo series demonstrating intentional framing",
      ],
      [
        "Light & timing",
        "Observe direction, softness, and golden-hour contrast.",
        "Re-shoot one subject in two lighting conditions",
      ],
      [
        "Culling & editing",
        "Select strongest frames and apply restrained adjustments.",
        "Publish a cohesive 5-photo mini-portfolio",
      ],
    ],
  },
  {
    title: "Graphic design",
    category: "Creative skills",
    prerequisite: "Familiarity with any layout tool",
    stages: [
      [
        "Hierarchy & grids",
        "Guide attention using scale, alignment, and whitespace.",
        "Redesign a poster using a 12-column grid",
      ],
      [
        "Typography",
        "Pair two complementary typefaces and refine line length.",
        "Build a reusable type-scale sheet",
      ],
      [
        "Color & contrast",
        "Create accessible palettes with clear foreground contrast.",
        "Design a social campaign kit in light and dark variants",
      ],
      [
        "Brand project",
        "Unify logo, palette, and layout into one visual system.",
        "Deliver a complete 4-page brand guideline PDF",
      ],
    ],
  },
  {
    title: "Spoken English",
    category: "Languages",
    prerequisite: "Basic reading comprehension",
    stages: [
      [
        "Listening & shadowing",
        "Imitate cadence, pauses, and stress patterns daily.",
        "Shadow five short clips and note new phrases",
      ],
      [
        "Everyday clarity",
        "Speak in concise, structured sentences without filler.",
        "Record a 2-minute daily summary for one week",
      ],
      [
        "Pronunciation & vocabulary",
        "Collect phrases in context rather than isolated words.",
        "Review 50 contextual flashcards aloud",
      ],
      [
        "Conversations & presentations",
        "Answer spontaneous questions clearly and calmly.",
        "Deliver a 5-minute mock talk with self-review",
      ],
    ],
  },
  {
    title: "University semester preparation",
    category: "Academics",
    prerequisite: "Course syllabus and exam dates",
    stages: [
      [
        "Syllabus mapping",
        "Break each subject into weekly modules and high-weight topics.",
        "Add all exam dates and topics to the planner",
      ],
      [
        "Active notes",
        "Summarize lectures into concise notes and question prompts.",
        "Convert weak chapters into flashcards",
      ],
      [
        "Problem sets & past papers",
        "Practice under timed conditions and log errors.",
        "Review Mistake Notebook entries every weekend",
      ],
      [
        "Final revision",
        "Focus strictly on unresolved topics and full mock papers.",
        "Complete two timed mock exams before finals",
      ],
    ],
  },
  {
    title: "General examination preparation",
    category: "Exam preparation",
    prerequisite: "Target exam pattern and syllabus",
    stages: [
      [
        "Diagnostic baseline",
        "Take one initial test to pinpoint strongest and weakest sections.",
        "Log baseline scores and topic priorities",
      ],
      [
        "Core concept mastery",
        "Study high-yield topics with daily spaced repetition.",
        "Finish first pass with flashcards per section",
      ],
      [
        "Timed drills & error log",
        "Build speed while tracking recurring mistake types.",
        "Resolve top 20 logged mistakes before mocks",
      ],
      [
        "Mock cycle",
        "Simulate real exam timing and post-test analysis.",
        "Complete a full mock series with trend notes",
      ],
    ],
  },
];
