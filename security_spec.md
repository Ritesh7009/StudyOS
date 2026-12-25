# StudyOS Security Specification (Payload-First TDD)

## 1. Data Invariants
1. Every document lives under `/users/{userId}` and MUST carry `ownerId == request.auth.uid == userId`.
2. Users cannot read, list, create, update, or delete any document under another user's `/users/{otherUid}` subtree.
3. All document IDs (`userId`, `courseId`, `moduleId`, `lessonId`, `pathId`, `noteId`, `bookmarkId`, `resourceId`, `taskId`, `sessionId`, `practiceId`, `attemptId`, `deckId`, `cardId`, `reviewId`) must match `^[a-zA-Z0-9_-]+$` and be ≤128 chars.
4. Subcollection records referencing a parent (`module`, `lesson` -> `course`; `attempt` -> `practice`; `card` -> `deck`) must verify parent existence via `exists()` on `create`.
5. `ownerId`, `createdAt`, `courseId`, `practiceId`, and `cardId` are immutable after creation.
6. All `createdAt`, `updatedAt`, and `reviewedAt` timestamps must equal `request.time`.
7. Standard writes require `request.auth.token.email_verified == true`.
8. Arrays are strictly bounded (`days <= 7`, `courses/entries/milestones_list/lessons/checklist <= 50`, `options <= 10`).
9. Review logs (`card_reviews`) and practice attempts (`attempts`) are append-only (no client `update` or `delete`).
10. No shadow/ghost fields are allowed on `create` (`hasAll` + `hasOnly`) or `update` (`affectedKeys().hasOnly(...)`).

## 2. The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Cross-account read**: User A calls `getDoc(/users/userB/notes/note1)` → Denied (`userId != auth.uid`).
2. **Cross-account list**: User A calls `getDocs(/users/userB/courses)` → Denied (`userId != auth.uid`).
3. **Owner spoofing on create**: User A creates `/users/userA/courses/c1` with `{ ownerId: "userB", ... }` → Denied (`incoming().ownerId == request.auth.uid`).
4. **Owner mutation on update**: User A updates `/users/userA/courses/c1` setting `ownerId: "userB"` → Denied (immutable `ownerId`).
5. **Shadow/ghost field injection**: User A creates `/users/userA/notes/n1` with extra `isAdmin: true` → Denied (`hasOnly`).
6. **Unverified email write**: User A (`email_verified: false`) creates `/users/userA/courses/c1` → Denied (`isVerified()`).
7. **ID poisoning**: User A creates `/users/userA/courses/${"a".repeat(200)}` → Denied (`isValidId`).
8. **Timestamp forgery**: User A creates `/users/userA/sessions/s1` with `createdAt: new Date("2020-01-01")` → Denied (`createdAt == request.time`).
9. **Unbounded array abuse**: User A updates `/users/userA/paths/p1` with `courses` of length 100 → Denied (`size() <= 50`).
10. **Orphaned lesson create**: User A creates `/users/userA/courses/nonexistent/lessons/l1` → Denied (`exists(course)`).
11. **Tampering with append-only review log**: User A updates `/users/userA/card_reviews/r1` setting `rating: "easy"` → Denied (`allow update: if false`).
12. **Type/size poisoning**: User A updates `/users/userA/courses/c1` setting `title: 12345` or a 5000-char title → Denied (`isValidCourse` type/size check).
