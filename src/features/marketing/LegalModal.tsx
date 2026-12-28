import { Modal } from "../../components/ui/common";

const privacyEmail = import.meta.env.VITE_PRIVACY_EMAIL?.trim();
const supportEmail = import.meta.env.VITE_SUPPORT_EMAIL?.trim();
const retention = import.meta.env.VITE_RETENTION_NOTICE?.trim();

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
      <p className="text-sm">
        <a className="link" href="https://currio.ai.studio/">Currio</a> · Beta
        <br />Operated by Ritesh Kumar Choubey, independent developer in India.
      </p>
      {topic === "privacy" && (
        <div className="stack text-sm">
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
              Theme preference, sidebar layout, course view mode, note drafts and any notes
              you explicitly save for offline reading are stored locally in your
              browser. Signing out clears cached offline notes.
            </p>
            <h3>Data export &amp; deletion</h3>
            <p>
              Settings offers a JSON export. Where enabled, account deletion requires
              reauthentication and removes your login and workspace, including answers and review history.
              Clear browser storage separately on other devices. Backup, infrastructure log
              and third-party deletion timelines are unverified.
            </p>
            {retention && <p>{retention}</p>}
            <p>{privacyEmail ? <a className="link" href={"mailto:" + privacyEmail}>Contact the operator privately</a>
              : "A private channel for privacy requests is not available yet. Do not post personal information on GitHub."}</p>
          </div>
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
        </div>
      )}
      {topic === "contact" && (
        <div className="stack text-sm">
          <p>Use the <a className="link" href="https://github.com/Ritesh7009/StudyOS/issues" target="_blank" rel="noopener noreferrer">Currio issue tracker on GitHub</a> for general feedback, feature requests, and non-sensitive bug reports.</p>
          <p>Issues are public. Never post account details, private notes or privacy requests there.</p>
          {supportEmail && <a className="link" href={"mailto:" + supportEmail}>Email support</a>}
          {privacyEmail && <a className="link" href={"mailto:" + privacyEmail}>Private privacy requests</a>}
        </div>
      )}
    </Modal>
  );
}
