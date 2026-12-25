# Currio 2.0 — Production Refinement Master Prompt

Act as a senior full-stack engineer, product designer, UX researcher, accessibility specialist, and QA engineer.

Upgrade the existing Currio application (https://currio.ai.studio/), formerly StudyOS, into a polished, reliable, production-grade personal learning management system.

Do not rebuild the application from scratch. Audit the existing implementation first, understand its architecture, and improve it incrementally without breaking working features.

The goal is to make Currio feel like a thoughtfully engineered premium SaaS product, with the clarity, responsiveness, consistency, and reliability expected from modern productivity applications.

## 1. Non-negotiable constraints

Preserve the existing:

- Firebase Authentication.
- Cloud Firestore database and existing user data.
- Owner-only Firestore security rules.
- Google authentication.
- YouTube Data API v3 integration.
- Same-origin authenticated server proxy.
- Course creation and importing workflows.
- Multi-playlist importing and module organization.
- Existing course builder and learning player.
- Notes, resources, practice, flashcards, planner, and analytics.
- Existing routes and backward compatibility.
- Currio branding and logo.
- Light and dark themes.

Firebase configuration:

- Project ID: `turnkey-pipe-6n96h`
- Database ID: `ai-studio-studyos-fa133adf-acce-4b15-87c3-7802069fd2f0`

The application runs on Google AI Studio Starter Tier.

Do not:

- Create another Firebase project.
- Introduce PostgreSQL requirements.
- Require Firebase Admin IAM access.
- Introduce mandatory paid APIs.
- Require Gemini API calls for basic features.
- Expose API keys or authentication tokens.
- Weaken Firestore security rules.
- Delete or reset existing user data.
- Populate real accounts with fake learning activity.
- Replace functional features with mock UI.
- Add unnecessary dependencies.
- Modify the archived Python backend unless genuinely necessary.
- Reintroduce localhost API URLs into production builds.

Every visible button must work. Every feature must have appropriate loading, success, error, disabled, empty, and recovery states.

## 2. Fix confirmed live UI/UX issues

The authenticated production application has been manually audited. The following issues were observed and must be addressed.

### A. Learning player curriculum sidebar

- Video durations such as 15:29 wrap vertically into separate lines.
- Long lesson titles are excessively truncated.
- Lessons become difficult to distinguish from one another.

Fix this by:

- Applying `min-width: 0` to appropriate flexible containers.
- Using `flex-shrink: 0` and `white-space: nowrap` for durations.
- Using tabular numerals for time values.
- Allowing lesson titles to occupy up to two lines.
- Providing full-title tooltips for truncated titles.
- Improving the relationship between icons, titles, and durations.
- Supporting expandable and resizable curriculum panels.
- Preserving individual lesson completion indicators.
- Automatically scrolling the active lesson into view.
- Expanding the active module when entering a lesson.

Test with unusually long lesson titles and durations over one hour.

### B. Analytics and dashboard heatmap

The consistency heatmap is disproportionately large. The Less and More legend labels wrap letter by letter and overlap surrounding content.

Redesign the shared heatmap component:

- Compact 14–18px cells on desktop.
- Responsive sizing on smaller screens.
- Clear month labels.
- Subtle weekday labels.
- Consistent spacing.
- Properly aligned non-wrapping legend.
- Tooltips showing exact dates and recorded study minutes.
- Accurate timezone-aware date calculations.
- No horizontal page overflow.
- No fake activity.

Ensure the same corrected component is used in both Overview and Analytics.

### C. Note autosave and dirty-state behavior

Live testing showed that notes can be automatically saved after the editor displayed an unsaved state. Opening and closing an untouched note editor also triggered an unnecessary discard confirmation.

Implement reliable note editor states:

- Untouched
- Unsaved changes
- Saving
- Saved
- Offline draft
- Save failed
- Conflict detected

Requirements:

- Opening and closing an untouched editor must not show a warning.
- Do not create an empty Firestore note.
- Do not mark default form initialization as a user edit.
- Compare normalized current content against the last saved snapshot.
- Debounce autosaving.
- Serialize concurrent writes.
- Prevent older writes from overwriting newer edits.
- Flush valid pending changes before closing where appropriate.
- If saving fails, preserve the draft and offer Retry.
- Warn only when edits are genuinely at risk.
- Preserve the last local draft during temporary connectivity loss.
- Scope local drafts to the authenticated user.
- Never expose another user's cached notes.

Apply equivalent dirty-state protections to other complex editors.

### D. Form validation

Practice and resource forms currently display enabled Save buttons even when required fields are empty.

Audit every form throughout Currio.

Implement:

- Required-field indicators.
- Inline validation messages.
- Appropriate submission disabling.
- Trimmed input validation.
- Meaningful maximum lengths consistent with Firestore rules.
- Duplicate prevention where appropriate.
- URL validation.
- Date-range validation.
- Numeric-range validation.
- Accessible error announcements.
- Automatic focus on the first invalid field.
- Protection against repeated submissions.
- Preserve entered data after recoverable failures.

For multiple-choice questions:

- Require at least two distinct options.
- Allow users to select the correct option directly.
- Prevent correct answers that do not exist in the options.
- Validate answer configuration when editing options.
- Avoid unnecessarily strict case-sensitive matching for short answers.

For external resources:

- Allow only appropriate safe URL protocols.
- Normalize valid URLs.
- Clearly identify unsupported URLs.
- Do not accept javascript: URLs.

## 3. Establish a unified design system

Preserve Currio's identity while significantly improving the interface.

Design direction:

- Premium academic productivity workspace.
- Calm, focused, intelligent, professional.
- Minimal without appearing unfinished.
- Visually distinct from existing proprietary applications.
- Designed for long study sessions.
- Avoid generic AI-generated SaaS aesthetics.

Use the experience quality of products such as Linear, Notion, Raycast, GitHub, and modern learning platforms as inspiration, without copying their proprietary interfaces.

Create shared design tokens for backgrounds, elevated surfaces, text colors, secondary text, borders, primary actions, semantic status colors, focus rings, shadows, border radii, typography, spacing, and animation timings.

Suggested theme directions:

| Token | Dark | Light |
|---|---|---|
| Main background | #11131B | #F7F7FA |
| Sidebar background | #161923 | #F0F1F5 |
| Card background | #1B1E2A | #FFFFFF |
| Elevated surface | #222635 | |
| Border | #303544 | #DFE2EA |
| Primary accent | #B9A7F5 | #6754B8 |
| Primary text | #F1F2F6 | #1D2230 |
| Secondary text | #A1A6B6 | #626979 |

Treat these as starting points, not mandatory exact values. Adjust them to meet accessibility contrast requirements.

Typography:

- Use a high-quality readable sans-serif font.
- Main page headings: approximately 26–30px.
- Section headings: 17–20px.
- Body text: 14–15px.
- Metadata: 12–13px.
- Use monospace selectively for code and numerical data.
- Maintain consistent hierarchy across all pages.

Create reusable components:

- PageHeader
- SectionHeader
- Button
- IconButton
- FormField
- SearchInput
- Select
- Tabs
- EmptyState
- ErrorState
- LoadingSkeleton
- ProgressBar
- StatCard
- ActionMenu
- ConfirmDialog
- Modal
- Drawer
- Tooltip
- Toast
- StatusBadge
- FilterBar
- CourseCard
- LessonRow

Replace inconsistent local implementations where practical.

Avoid excessive rounded cards, heavy glassmorphism, decorative gradients everywhere, huge headings, excessive whitespace, unnecessary pill-shaped labels, repetitive explanatory paragraphs, decorative numbering and badges, excessive animations, and unnecessary visual clutter.

## 4. Global application shell

Refine the sidebar and navigation.

Preserve these sections:

- Workspace: Overview, My Courses, Learning Paths, Study Planner.
- Study: Notes, Practice, Revision, Resources.
- Insights: Analytics.
- Settings and profile controls.

Improve:

- Active navigation indicators.
- Sidebar collapse behavior.
- Icon and label alignment.
- Consistent item heights.
- Keyboard navigation.
- Sidebar scrolling.
- Tooltips in collapsed mode.
- User profile menu.
- Mobile navigation drawer.

Header:

- Show only one breadcrumb system.
- Remove duplicate breadcrumbs in course pages.
- Keep Resume visible only when a valid lesson exists.
- Maintain a global Create action.
- Remove repeated page headings.
- Make contextual actions easy to discover.

Keyboard shortcuts:

- Display Ctrl+K on Windows and Linux.
- Display Cmd+K on macOS.
- Support both shortcut variants where appropriate.
- Avoid intercepting shortcuts while typing into fields.
- Maintain the keyboard shortcut reference.

Global search:

- Search courses, modules, lessons, notes, resources, practice items, and flashcards.
- Group results by entity type.
- Highlight matching text.
- Support keyboard navigation.
- Provide clear no-result states.
- Navigate directly to the appropriate entity.
- Do not return deleted or inaccessible entities.

## 5. Redesign the Overview dashboard

Make the dashboard answer three questions immediately:

1. What should I study now?
2. How much progress have I made?
3. What should I revise or complete next?

For returning users:

- Compact personalized greeting.
- Continue Learning as the main action.
- Current lesson and course information.
- Course completion and estimated remaining time.
- Today's scheduled tasks.
- Revision due count.
- Weekly activity.
- Recent courses.
- Compact consistency heatmap.
- Useful resume actions.

For new users, replace the overwhelming zero-filled dashboard with a helpful, intentional onboarding experience.

Present a compact getting-started checklist:

- Create or import your first course.
- Organize lessons into modules.
- Set a realistic study goal.
- Create a study plan.
- Start learning.

Use actual user actions to mark steps complete. Allow users to dismiss the checklist and reopen it from Settings.

Do not automatically generate sample courses in real accounts. Provide an optional demo workspace or clearly identified templates.

Remove repeated Create Course and Import Playlist buttons. Keep one clear primary action and relevant secondary actions.

## 6. Course library

Improve My Courses as a scalable personal course collection.

Course cards should include:

- Useful course cover or playlist thumbnail.
- Course title.
- Category.
- Difficulty.
- Lesson and module counts.
- Completed lessons.
- Progress.
- Estimated remaining duration.
- Continue or Start Learning action.
- Three-dot action menu.

Support:

- Grid and list views.
- Persistent filters.
- Search.
- Category filters.
- Difficulty filters.
- Status filters.
- Sorting.
- Archived course view.
- Clear all filters.

Use readable labels:

- Recently accessed
- Recently created
- Name (A–Z)
- Completion progress
- Not started
- In progress
- Completed
- Archived

Distinguish between no courses created yet, no courses matching current filters, and courses failing to load.

For imported courses, use the actual YouTube playlist thumbnail by default when available. Keep existing landscape covers as optional alternatives. Provide a fallback illustration or topic-specific cover when the thumbnail cannot load.

Course actions:

- Open
- Continue
- Edit curriculum
- Edit course details
- Duplicate
- Archive
- Restore
- Export
- Reset progress
- Delete

Place destructive actions at the bottom of the menu. Ensure all actions are functional and update the UI correctly.

## 7. Course creation and import studio

Preserve all three existing creation modes:

1. From scratch
2. YouTube playlist
3. Multiple playlists and videos

Improve the import studio into a genuine step-by-step workflow:

1. Select creation method.
2. Enter sources.
3. Preview and select lessons.
4. Organize modules.
5. Review and import.

Each step should have a clear purpose. Do not display every control simultaneously in an excessively long modal.

Use a large responsive dialog or dedicated full-page import workspace for complex imports.

Requirements:

- Sticky dialog header.
- Sticky action footer.
- Predictable Back and Next navigation.
- Accessible Close action.
- Preserve progress between steps.
- Prevent accidental loss of selections.
- Accurate step indicators.
- Avoid nested scrolling where possible.
- Show playlist metadata.
- Show total and selected video counts.
- Show available and unavailable videos.
- Show duplicates.
- Show selected duration.
- Show non-embeddable videos clearly.
- Allow selection by search, range, and bulk action.
- Keep imported playlist ordering.
- Support multiple sources.
- Support auto-splitting and custom modules.
- Allow renaming modules before import.
- Allow mapping individual lessons to modules.
- Show a final import summary.

During import:

- Display real progress.
- Prevent duplicate submissions.
- Support safe cancellation between committed batches.
- Report partially completed imports accurately.
- Allow retrying failed records without duplication.
- Keep the user informed of saved and pending items.
- Invalidate relevant cached course queries after completion.

Retain Firestore batch-size safety and cursor-based pagination.

Verify imports containing 1 video, 10 videos, 158 videos, 500+ videos, multiple playlists, duplicate videos, private or deleted videos, invalid URLs, and partial upstream failures.

Do not unnecessarily consume YouTube API quota in automated tests. Use controlled fixtures for large imports and limited live smoke tests.

## 8. Course builder

Improve the existing curriculum builder without removing working functionality.

Requirements:

- Clear course metadata.
- Saved, Saving, Unsaved and Failed indicators.
- Sticky editing toolbar.
- Drag-and-drop module ordering.
- Drag-and-drop lesson ordering.
- Keyboard-accessible reorder alternatives.
- Move lessons between modules.
- Expand and collapse modules.
- Jump to modules.
- Search lessons.
- Bulk lesson selection.
- Undo and redo eligible outline changes.
- Duplicate modules and lessons.
- Accurate module durations and progress.
- Clear Add Lesson actions.

Support lesson types:

- YouTube video
- Text lesson
- Coding exercise
- External resource
- Quiz
- Assignment
- Project milestone

Only display types that have fully working creation, editing, and learning interfaces.

Make editing and deletion easy to discover.

Module deletion must support:

- Cancel.
- Move lessons to another module before deletion.
- Delete module and its lessons.
- Correct cascade cleanup.
- Accurate consequences.
- Real progress.
- Safe retry.

When a course or module is deleted:

- Remove stale UI references.
- Clear invalid resume links.
- Update relevant learning paths.
- Update planner tasks.
- Clean up related bookmarks and progress.
- Preserve independent notes and shared resources.
- Preserve immutable historical records where required.
- Do not delete unrelated user data.

Verify persistence after reloading the application.

## 9. Immersive learning workspace

The learning player is Currio's most important screen.

Create a focused three-pane workspace:

**Left:**

- Course curriculum.
- Module hierarchy.
- Search.
- Completion indicators.
- Lesson duration.

**Center:**

- Responsive video or lesson content.
- Lesson title.
- Creator and source information.
- Previous and next lesson.
- Completion action.
- Bookmark action.
- Study timer.
- Relevant lesson metadata.

**Right:**

- Notes
- Practice
- Resources
- Summary

Improve:

- Resizable panels with sensible minimum widths.
- Persistent panel layout.
- Collapsible left and right panels.
- Theater mode.
- Focus mode.
- Comfortable video viewing.
- Responsive text-lesson layout.
- Clear active lesson indication.

On smaller displays:

- Prioritize lesson content.
- Show curriculum in a drawer.
- Present study tools as accessible tabs or a bottom sheet.
- Avoid compressing all three panels into unreadable columns.

YouTube playback:

- Preserve official YouTube iframe integration.
- Verify actual video playback.
- Handle unavailable and non-embeddable videos.
- Provide a clear Open on YouTube fallback.
- Restore playback checkpoints where supported.
- Retain throttled checkpoint saving.
- Flush meaningful progress on lesson changes using safe methods.
- Avoid writing to Firestore on every playback event.
- Avoid claiming that playback automatically proves mastery.

Completion:

- Support mark complete and mark incomplete.
- Update course and module progress immediately after success.
- Respect automatic completion preferences.
- Respect automatic next-lesson preferences.
- Prevent accidental repeated completion actions.

Notes integration:

- Create notes linked to the current lesson.
- Insert a playback timestamp.
- Allow clicking timestamps to seek where supported.
- Preserve Markdown rendering.
- Support note-to-flashcard creation.
- Prevent drafts from leaking between lessons or accounts.

## 10. Learning paths

Make Learning Paths feel like structured educational roadmaps.

Preserve the existing Python Backend Engineer template.

Present paths with:

- Title.
- Goal.
- Description.
- Course count.
- Overall completion.
- Estimated remaining study time.
- Target deadline.
- Current milestone.

Provide:

- List view.
- Roadmap view.
- Course ordering.
- Prerequisites.
- Milestones.
- Editable target dates.
- Archive and restore.
- Duplicate.
- Delete with confirmation.

Improve roadmap visualization without making it overly decorative.

Show completed courses, current courses, upcoming courses, prerequisites, and blocked or missing dependencies.

Detect invalid prerequisite references and dependency cycles.

Add optional, clearly identified templates for:

- Python Backend Engineering
- DSA with Python
- Java and Spring Boot
- Frontend Development
- Machine Learning Fundamentals
- DevOps Fundamentals
- System Design

Templates must not be presented as complete curated courses unless real content is supplied. Provide editable structures and milestones that users can populate with their own resources.

## 11. Study planner

Replace technical user-facing language.

- Change "Generate deterministic study schedule" to "Generate study plan".
- Change "Respect learning path prerequisites (topological sort)" to "Follow the recommended course order".

Provide polished views:

- Today
- Week
- Month
- Upcoming
- Backlog

Improve:

- Task creation.
- Editing.
- Due-date changes.
- Priority.
- Estimated study time.
- Completion.
- Rescheduling.
- Overdue tasks.
- Generated and manual task differentiation.

The planner should respect:

- Daily study target.
- Active weekdays.
- Existing scheduled tasks.
- Completed lessons.
- Course priorities.
- Deadline constraints.
- Estimated lesson durations.

Before generating a plan, show:

- Selected courses or learning paths.
- Total remaining learning time.
- Available study time.
- Proposed completion date.
- Whether the deadline is realistically achievable.

If a deadline is unrealistic, clearly explain why and offer reasonable alternatives without silently overloading the schedule.

If no courses exist, show an actionable empty state with Create Course and Import Playlist actions.

Ensure calendar export remains functional.

## 12. Notes workspace

Make Notes a dependable personal knowledge base.

Improve:

- Search.
- Tags.
- Course-based filtering.
- Pinned notes.
- Sorting by recently updated.
- Note previews.
- Selected note layout.
- Mobile note navigation.

Editor:

- Write mode.
- Preview mode.
- Split mode.
- Markdown toolbar.
- Headings.
- Bold and italic.
- Lists.
- Checklists.
- Tables.
- Code blocks.
- Links.
- Syntax highlighting.
- Lesson timestamps.

Add helpful quality-of-life features:

- Copy code blocks.
- Copy Markdown.
- Export Markdown.
- Duplicate note.
- Pin and unpin.
- Create flashcard from selected content where appropriate.
- Link or unlink lessons and courses safely.
- Persistent drafts.
- Reliable autosave.

Do not introduce a complex rich-text document format that breaks existing Markdown notes.

Sanitize rendered Markdown and any supported HTML.

## 13. Practice and coding workspace

Refine the current Practice section.

Provide clearly separated types:

- Coding exercises
- Multiple-choice questions
- True/false questions
- Short answers
- Assignments
- Project milestones

Improve:

- Topic search and filtering.
- Difficulty.
- Course and lesson association.
- Completion status.
- Attempt history.
- Explanations.
- Answer feedback.
- Draft persistence.

For coding:

- Syntax highlighting.
- Line numbers.
- Automatic indentation.
- Language selection.
- Starter code.
- Examples.
- Constraints.
- Copy and reset code.
- Save draft.
- Clear explanation of whether execution is supported.

**Optional, after core fixes pass:** Investigate browser-local Python execution using Pyodide. Only implement if feasible within the existing architecture.

Requirements:

- Lazy-load the Python runtime.
- Run execution in a Web Worker.
- Provide execution timeouts and a Stop action.
- Limit excessive output.
- Avoid freezing the UI.
- Do not expose application tokens or Firebase credentials.
- Do not introduce mandatory paid execution APIs.
- Do not falsely claim complete sandbox isolation.
- Explain that browser execution has limitations.
- Preserve the existing non-execution editor as a fallback.

Do not execute arbitrary Python directly on the Node.js server.

## 14. Revision and flashcards

Improve the Revision Center while preserving SM-2 scheduling.

Distinguish between:

- No flashcards created.
- Flashcards exist but none are due.
- Flashcards are due today.
- Overdue revision items.

Never display "All caught up" to a new user who has no cards.

Provide:

- Deck search.
- Deck statistics.
- Cards due.
- Total cards.
- Review session progress.
- Review history.
- Card editing.
- Move cards between decks.
- Duplicate cards.
- Suspend or restore cards if compatible with the data model.
- Safe deck deletion.

Flashcard review interface:

- Clean card presentation.
- Reveal Answer.
- Again, Hard, Good, Easy.
- Accurate scheduling feedback.
- Keyboard shortcuts.
- Session summary.

Support Markdown and code flashcards.

Consider CSV and compatible Anki text/CSV import and export.

Do not claim full .apkg compatibility unless it is actually implemented and tested.

Verify the scheduling algorithm with deterministic date-based tests.

## 15. Resource library

Improve usability for saved study resources.

Support:

- YouTube videos.
- YouTube playlists.
- Documentation.
- Articles.
- GitHub repositories.
- External courses.
- PDF links.
- General websites.

Provide:

- Search.
- Collections.
- Tags.
- Favorites.
- Sorting.
- Grid and list views.
- Clear resource type icons.
- Open resource.
- Edit.
- Copy link.
- Link to lesson or course.
- Remove link without deleting the shared resource.
- Delete resource.

Improve form labels: use "URL" rather than "Url", and use a multiline description field where appropriate.

Help users select existing collections and tags.

Detect obvious duplicate resources while permitting intentional duplicates if the user explicitly chooses.

Keep PDFs as external links under the current infrastructure. Do not introduce storage billing requirements.

## 16. Analytics

Make analytics actionable rather than decorative.

Accurately distinguish:

- Actual study time.
- Planned study time.
- Estimated remaining content duration.
- Completed lessons.
- Practice attempts.
- Revision activity.

Provide:

- Weekly study minutes.
- Monthly study minutes.
- Current and longest streak.
- Course completion breakdown.
- Study target adherence.
- Recent learning activity.
- Practice accuracy.
- Topic mastery where enough evidence exists.
- Revision performance.

Use:

- Compact charts.
- Clear axis labels.
- Accessible color encoding.
- Meaningful tooltips.
- Date range controls.
- Accurate empty states.

Do not display fabricated metrics. Do not represent watched videos as proof of topic mastery.

Avoid oversized charts when the dataset is empty. Ensure the corrected heatmap legend does not wrap or overlap.

Audit time calculations to prevent double-counting, negative durations, incorrect date boundaries, invalid streak calculations, deleted-course reference errors, division-by-zero, and misleading percentages on empty datasets.

## 17. Settings and account management

Organize Settings into logical sections:

- Account
- Appearance
- Study preferences
- Playback preferences
- Keyboard shortcuts
- Data and privacy
- Accessibility

Support Light, Dark, and System themes.

Preserve theme preferences across reloads. Use the user's locale for date and time formatting. Do not force US date formats for all users.

Make account management authentication-provider-aware.

For Google-authenticated users:

- Clearly identify Google as their sign-in method.
- Do not present misleading password-management actions.
- Offer linking another supported sign-in method only if available, appropriate, and securely implemented.

For email/password users:

- Preserve password reset.
- Preserve email verification.
- Explain unavailable authentication methods accurately.

Do not claim that Email/Password authentication works unless it is genuinely enabled and tested.

Data controls:

- Export personal data.
- Explain what is included.
- Preserve import/export compatibility.
- Safe account deletion.
- Require reauthentication where necessary.
- Clearly report failures or partial cleanup.
- Never remove unrelated records.

Provide an appropriately separated Danger Zone for destructive account operations.

## 18. Loading, error and empty states

Standardize application states across every route and feature.

Loading:

- Use meaningful skeletons matching final layouts.
- Maintain the application shell during route loading.
- Avoid blank white or dark screens.
- Avoid temporary page reflow.
- Provide timeout and retry behavior where appropriate.

Empty states:

- Explain what is missing.
- Provide one relevant primary action.
- Avoid large empty areas and excessive decorative content.

Differentiate truly empty collections from filtered results.

Error states:

- Explain what happened in understandable language.
- Preserve user-entered data.
- Provide Retry where appropriate.
- Do not expose raw stack traces or secrets.
- Do not falsely show success after failed writes.

Install route-level error boundaries and recoverable fallback screens. Prevent one failed feature from crashing the entire application.

## 19. Responsive design

Conduct a complete responsive audit.

Test viewport widths: 320px, 375px, 390px, 430px, 768px, 1024px, 1280px, 1440px, and 1920px.

Fix:

- Horizontal overflow.
- Clipped controls.
- Broken modals.
- Overlapping text.
- Unreadable tables.
- Excessive whitespace.
- Navbar overflow.
- Inaccessible dropdown menus.
- Nested scrolling issues.
- Keyboard-covered mobile inputs.
- Tiny touch targets.

Desktop:

- Preserve productive multi-pane layouts.
- Use available space intelligently.

Tablet:

- Collapse secondary panels when necessary.

Mobile:

- Use accessible navigation drawers.
- Prioritize content.
- Make important controls reachable.
- Use stacked forms.
- Support safe-area insets.
- Provide touch-friendly controls.
- Ensure users can create, import, study, edit and delete courses without requiring a desktop.

## 20. Accessibility and interaction quality

Aim for WCAG 2.2 AA.

Audit:

- Text contrast.
- Focus visibility.
- Keyboard-only navigation.
- Screen-reader labels.
- Heading hierarchy.
- Form labels.
- Dialog focus trapping.
- Focus restoration.
- Semantic tabs.
- Accessible progress announcements.
- Reduced-motion preferences.
- Touch-target sizes.

Do not use color alone to indicate status.

Replace inappropriate checkbox semantics on visual tab groups with accessible tab or appropriate button semantics.

Motion:

- Subtle 150–220ms transitions.
- Small contextual animations.
- Smooth panel expansion.
- Meaningful feedback for completed actions.
- Respect prefers-reduced-motion.

Avoid heavy animated backgrounds and animations that interfere with reading, typing or studying.

## 21. Performance and Firebase efficiency

Optimize the existing application.

Requirements:

- Lazy-load heavy routes.
- Lazy-load coding runtimes and editors.
- Minimize unnecessary rerenders.
- Avoid repeated identical Firestore queries.
- Clean up subscriptions on unmount.
- Debounce search and autosave.
- Paginate large collections.
- Virtualize genuinely large lists.
- Preserve cached data during background refetches.
- Prevent request race conditions.
- Correctly invalidate caches after mutations.
- Avoid N+1 Firestore reads.
- Avoid unnecessary writes during playback.
- Keep retry behavior bounded.
- Avoid retry storms.

Preserve current majority-free-tier architecture. Do not enable paid services automatically.

Audit bundle sizes and report meaningful improvements. Do not claim performance scores that have not been measured.

## 22. Offline and PWA experience

Improve existing offline and PWA functionality where feasible.

Requirements:

- Accurate online/offline indication.
- Offline access to explicitly cached notes.
- Safe local drafts.
- Clear synchronization status.
- Recoverable pending changes.
- Installable application experience if supported.

Review:

- Web app manifest.
- App icons.
- Theme colors.
- Launch behavior.
- Service worker update handling.
- Cache versioning.
- Stale-cache recovery.

Do not cache sensitive authenticated API responses indiscriminately.

Do not let service workers serve another account's data.

Clear user-scoped private caches appropriately on sign-out.

Do not claim YouTube videos are downloadable or playable offline unless there is a separately authorized mechanism.

Never download YouTube videos as part of offline support.

## 23. Security and data integrity

Audit Firebase rules and application-level validation.

Maintain strict owner-only authorization.

Test:

- Unauthenticated document access.
- Cross-account access.
- Forbidden root paths.
- Invalid field writes.
- Immutable historical records.
- Unauthorized ownership changes.
- Malformed inputs.
- Unsafe resource URLs.
- Malicious Markdown content.

Server:

- Preserve Firebase ID token verification.
- Preserve same-origin API routing.
- Keep YouTube API keys server-side.
- Apply appropriate request-size limits.
- Rate-limit expensive upstream requests where feasible.
- Avoid logging tokens or secrets.
- Handle invalid, expired, and missing tokens.
- Return safe error messages.

Never weaken security rules to resolve permission errors.

If new fields are required:

- Update the application schema and security rules together.
- Maintain backward compatibility.
- Add validation.
- Write regression tests.
- Deploy rules only after reviewing their effect.

Do not perform destructive schema migrations.

## 24. Complete functional QA audit

Do not stop after making the UI visually attractive. Audit every existing interaction.

Create a test matrix for:

**Authentication:**

- Google sign-in.
- Sign-out.
- Session restoration.
- Expired-token recovery.
- Enabled email authentication workflows.

**Courses:**

- Create.
- Edit.
- Duplicate.
- Archive.
- Restore.
- Import.
- Export.
- Delete.
- Reload persistence.

**Modules:**

- Create.
- Rename.
- Edit descriptions.
- Reorder.
- Move lessons.
- Duplicate.
- Delete.
- Verify remaining lesson counts.

**Lessons:**

- Add.
- Edit.
- Reorder.
- Bookmark.
- Complete.
- Mark incomplete.
- Delete.
- Resume.
- Playback checkpoint restoration.

**Notes:**

- Create.
- Autosave.
- Edit.
- Pin.
- Search.
- Export.
- Delete.
- Offline draft recovery.
- Unsaved-change protection.

**Learning paths:**

- Create.
- Edit.
- Reorder.
- Prerequisites.
- Archive.
- Restore.
- Delete.

**Planner:**

- Manual task creation.
- Schedule generation.
- Task completion.
- Rescheduling.
- Overdue recovery.
- Clear generated tasks.
- Calendar export.

**Practice:**

- Exercise creation.
- Editing.
- Draft persistence.
- Quiz grading.
- Attempt history.
- Deletion.

**Revision:**

- Deck creation.
- Card creation.
- Card movement.
- Review.
- Scheduling.
- Card deletion.
- Deck deletion.

**Resources:**

- Create.
- Edit.
- Search.
- Favorite.
- Collections.
- Link and unlink.
- Import and export.
- Delete.

Test failure scenarios:

- Slow internet.
- Offline state.
- Invalid URLs.
- Invalid form values.
- Failed Firestore writes.
- Failed YouTube requests.
- Expired authentication.
- Duplicate submissions.
- Multiple simultaneous tabs.
- Very long content.
- Deleted entities.
- Empty collections.
- Large playlists.

Use isolated, disposable test records. Never modify or delete genuine user content during testing. Remove disposable test records after tests.

## 25. Required implementation order

Implement in phases.

### Phase 1

- Audit current code.
- Fix confirmed bugs.
- Fix autosave and validation.
- Fix heatmap and learning sidebar.
- Add regression coverage.

### Phase 2

- Establish shared design system.
- Refine application shell.
- Standardize loading, dialogs, forms, and empty states.
- Improve accessibility.

### Phase 3

- Improve Dashboard.
- Improve Courses.
- Improve Import Studio.
- Improve Course Builder.
- Improve Learning Workspace.

### Phase 4

- Improve all remaining study tools.
- Improve Analytics.
- Improve Settings.
- Improve onboarding.

### Phase 5

- Responsive audit.
- Performance optimization.
- Security audit.
- Offline/PWA verification.

### Phase 6

- Evaluate optional new features.
- Implement only feasible, fully functional additions.

### Phase 7

- Comprehensive regression testing.
- Final production verification.
- Deployment readiness review.

Do not leave existing features broken between phases.

## 26. Final acceptance criteria

Before declaring the work complete:

- Run the production build.
- Run TypeScript checks.
- Run lint checks.
- Run regression tests.
- Run Firestore rules validation.
- Run Emulator security tests if supported.
- Run authenticated end-to-end tests where possible.
- Verify production same-origin API routing.
- Verify real playlist metadata fetching.
- Verify deletion and reload persistence.
- Verify responsive layouts.
- Verify no obvious text clipping or overflow.
- Verify loading and failure recovery.
- Verify keyboard interactions.
- Verify both light and dark themes.

Do not report tests as passed if they were not executed.

If the environment cannot execute a test, document:

- The exact test that remains unverified.
- Why it could not run.
- How to execute it later.

## 27. Final delivery report

Create `docs/refinement-report.md` containing:

1. Issues discovered.
2. Root causes.
3. Fixes implemented.
4. Files modified.
5. Design-system changes.
6. New functionality.
7. Existing functionality preserved.
8. Firestore schema or rule changes.
9. Tests executed and actual results.
10. Performance measurements where available.
11. Remaining limitations.
12. Deployment instructions.
13. Manual verification checklist.

The final result should be a cohesive, functional, responsive, secure, premium learning workspace.

The priority is quality over feature count. Do not add features merely to make the application look impressive.

Start by inspecting the existing codebase and identifying the actual root causes. Then implement the improvements in the specified order.
