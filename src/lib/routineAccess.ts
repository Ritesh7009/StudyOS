export async function readRoutineExport<T>(read: () => Promise<T[]>) {
  try {
    return { routines: await read() };
  } catch (error) {
    // Only a denied routines read can produce an explicitly partial export.
    // Connection errors and other failures still abort the download.
    if (!(error instanceof Error) || (error as Error & {code?:string}).code !== "permission-denied") throw error;
    return {
      routines: null,
      omittedCollections: ["routines"],
      routineExportWarning: "Incomplete export. Firestore denied access to study routines. Scheduled tasks are included. Retry after routine access is restored.",
    };
  }
}
