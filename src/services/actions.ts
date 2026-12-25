import { toast } from "sonner";
import { confirmDialog } from "../stores/confirm";
import { qc } from "./api";
import { deleteCourseCascade, deleteModuleCascade } from "./firestoreApi";

export async function confirmDeleteCourse(
  course: { id: string; title: string; count?: number },
  onDeleted?: () => void,
): Promise<boolean> {
  let deleted = false;
  await confirmDialog({
    title: "Delete course permanently?",
    itemName: course.title,
    description:
      "This permanently removes this course and cleans up linked references across your workspace.",
    consequences: [
      "All modules and lessons in this course will be deleted.",
      "Lesson completion progress, bookmarks, and course-specific tasks will be removed.",
      "This course will be removed from any learning paths.",
      "Shared resources and independent notes are kept (dead links are cleared).",
      "Historical study sessions and review logs are preserved.",
    ],
    confirmLabel: "Delete course",
    destructive: true,
    onConfirm: async (report) => {
      const summary = await deleteCourseCascade(course.id, report);
      await qc.invalidateQueries();
      deleted = true;
      toast.success(
        `Deleted “${course.title}” (${summary.deleted_modules} module${summary.deleted_modules === 1 ? "" : "s"}, ${summary.deleted_lessons} lesson${summary.deleted_lessons === 1 ? "" : "s"})`,
      );
      onDeleted?.();
    },
  });
  return deleted;
}

export async function confirmDeleteModule(
  courseId: string,
  mod: { id: string; title: string; lessons: { id: string }[] },
  otherModules: { id: string; title: string }[],
  onChooseMove?: () => void,
): Promise<boolean> {
  const lessonCount = mod.lessons.length;
  const hasOthers = otherModules.length > 0 && lessonCount > 0;
  let deleted = false;
  await confirmDialog({
    title: "Delete module?",
    itemName: mod.title,
    description:
      lessonCount > 0
        ? `This module contains ${lessonCount} lesson${lessonCount === 1 ? "" : "s"}. ${hasOthers ? "You can move those lessons to another module first, or delete the module and all its lessons permanently." : "Deleting it will permanently remove those lessons and their progress."}`
        : "This empty module will be permanently removed and remaining module order will be updated.",
    consequences:
      lessonCount > 0
        ? [
            `${lessonCount} lesson${lessonCount === 1 ? "" : "s"}, their progress, bookmarks, and linked tasks will be removed if deleted.`,
            "Notes and shared resources are preserved (lesson links are cleared).",
          ]
        : undefined,
    confirmLabel: lessonCount > 0 ? "Delete module & lessons" : "Delete module",
    destructive: true,
    secondaryLabel: hasOthers && onChooseMove ? "Move lessons first" : undefined,
    onSecondary: hasOthers && onChooseMove ? () => onChooseMove() : undefined,
    onConfirm: async (report) => {
      await deleteModuleCascade(courseId, mod.id, null, report);
      await qc.invalidateQueries();
      deleted = true;
      toast.success(`Deleted module “${mod.title}”`);
    },
  });
  return deleted;
}
