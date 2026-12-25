export type RoadmapTemplate = {
  title: string;
  prerequisite: string;
  stages: [topic: string, objective: string, milestone: string][];
};

export const templates: RoadmapTemplate[] = [
  {
    title: "DSA with Python",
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
];
