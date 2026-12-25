/**
 * Firestore Security Rules Test Spec (Dirty Dozen payloads from security_spec.md)
 * Run locally against the Firebase Emulator Suite once @firebase/rules-unit-testing is installed:
 *   npx firebase emulators:exec --only firestore "npx vitest run firestore.rules.test.ts"
 */
export const dirtyDozenCases = [
  { id: 1, name: "Cross-account read", path: "/users/userB/notes/n1", actor: "userA", expected: "PERMISSION_DENIED" },
  { id: 2, name: "Cross-account list", path: "/users/userB/courses", actor: "userA", expected: "PERMISSION_DENIED" },
  { id: 3, name: "Owner spoofing on create", path: "/users/userA/courses/c1", actor: "userA", payload: { ownerId: "userB" }, expected: "PERMISSION_DENIED" },
  { id: 4, name: "Owner mutation on update", path: "/users/userA/courses/c1", actor: "userA", payload: { ownerId: "userB" }, expected: "PERMISSION_DENIED" },
  { id: 5, name: "Shadow field injection", path: "/users/userA/notes/n1", actor: "userA", payload: { isAdmin: true }, expected: "PERMISSION_DENIED" },
  { id: 6, name: "Unverified email write", path: "/users/userA/courses/c1", actor: "userA_unverified", expected: "PERMISSION_DENIED" },
  { id: 7, name: "ID poisoning (200 chars)", path: "/users/userA/courses/" + "a".repeat(200), actor: "userA", expected: "PERMISSION_DENIED" },
  { id: 8, name: "Timestamp forgery", path: "/users/userA/sessions/s1", actor: "userA", payload: { createdAt: "2020-01-01T00:00:00Z" }, expected: "PERMISSION_DENIED" },
  { id: 9, name: "Unbounded array (>50 courses)", path: "/users/userA/paths/p1", actor: "userA", payload: { coursesCount: 100 }, expected: "PERMISSION_DENIED" },
  { id: 10, name: "Orphaned lesson create", path: "/users/userA/courses/missing/lessons/l1", actor: "userA", expected: "PERMISSION_DENIED" },
  { id: 11, name: "Update append-only card_reviews", path: "/users/userA/card_reviews/r1", actor: "userA", payload: { rating: "easy" }, expected: "PERMISSION_DENIED" },
  { id: 12, name: "Value type poisoning", path: "/users/userA/courses/c1", actor: "userA", payload: { title: 12345 }, expected: "PERMISSION_DENIED" },
];
