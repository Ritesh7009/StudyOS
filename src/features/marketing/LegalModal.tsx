import { Modal } from "../../components/ui/common";

export type LegalTopic = "privacy" | "terms" | "contact";

export default function LegalModal({
  topic,
  close,
}: {
  topic: LegalTopic;
  close: () => void;
}) {
  const title =
    topic === "privacy"
      ? "Privacy Notice"
      : topic === "terms"
        ? "Terms of Use"
        : "Contact & Feedback";

  return (
    <Modal title={title} close={close} wide>
      {topic === "privacy" && (
        <div className="stack text-sm">
          <p>
            This summary describes how the current Currio application handles
            account and learning data. Review and replace any operator details
            before broad public launch.
          </p>
          <div className="stack !gap-2">
            <h3>What is stored</h3>
            <p>
              When you sign in with Google or email/password, Currio stores your
              profile, courses, modules, lessons, playback progress, notes,
              bookmarks, resources, planner tasks, practice drafts, flashcards,
              and study sessions in your private owner-scoped Cloud Firestore
              account.
            </p>
            <h3>YouTube content</h3>
            <p>
              Playlist and video metadata previews are requested on demand
              through the application server proxy from the YouTube Data API v3.
              Embedded video playback connects directly to YouTube and is
              subject to{" "}
              <a
                className="link"
                href="https://policies.google.com/privacy"
                target="_blank"
                rel="noopener noreferrer"
              >
                Google’s Privacy Policy
              </a>
              .
            </p>
            <h3>Browser storage</h3>
            <p>
              Theme preference, sidebar layout, course view mode, and any notes
              you explicitly save for offline reading are stored locally in your
              browser. Signing out clears cached offline notes.
            </p>
            <h3>Data export &amp; deletion</h3>
            <p>
              You can export your data as JSON or permanently delete your
              account inside Settings at any time.
            </p>
          </div>
          <small>
            Owner review note: Add your legal entity name, jurisdiction, and
            data protection contact address before publishing publicly.
          </small>
        </div>
      )}

      {topic === "terms" && (
        <div className="stack text-sm">
          <p>
            Currio is a personal learning workspace for organizing publicly
            accessible educational links, notes, schedules, and revision cards.
          </p>
          <div className="stack !gap-2">
            <h3>Your account &amp; content</h3>
            <p>
              You remain responsible for the courses, notes, links, and code
              drafts you add to your workspace. Verify that you have the right
              to save or link to external resources.
            </p>
            <h3>Third-party videos</h3>
            <p>
              Embedded YouTube videos are provided directly by YouTube. Creators
              may disable embedding or remove videos at any time. Using embedded
              YouTube playback is subject to the{" "}
              <a
                className="link"
                href="https://www.youtube.com/t/terms"
                target="_blank"
                rel="noopener noreferrer"
              >
                YouTube Terms of Service
              </a>
              .
            </p>
            <h3>Service availability</h3>
            <p>
              Practice coding exercises save drafts privately for study and do
              not execute submitted code. Always export backups of important
              personal notes or curricula.
            </p>
          </div>
          <small>
            Owner review note: Add governing law, acceptable-use terms, and
            liability clauses reviewed for your deployment region.
          </small>
        </div>
      )}

      {topic === "contact" && (
        <div className="stack text-sm">
          <p>
            Currio does not publish an unverified support email or fake contact
            form inside this workspace.
          </p>
          <p>
            Once you deploy Currio, add your real support email, issue tracker
            URL, or feedback channel here so learners can reach you directly.
          </p>
          <small>
            Owner review note: Configure a monitored support address or
            feedback destination before inviting external users.
          </small>
        </div>
      )}
    </Modal>
  );
}
