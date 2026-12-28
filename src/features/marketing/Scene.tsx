import editingCover from "../../assets/images/course_cover_editing_1798464870876.webp";
import photoFallback from "../../assets/images/course_cover_photo_1798464870222.webp";
import type { DemoLesson, Subject } from "./sample";
import "./scene.css";

export function Scene({ subject, lesson }: { subject: Subject; lesson: DemoLesson }) {
  const film = subject === "editing";
  return (
    <figure className={"scene scene-" + lesson.id}>
      <img
        src={film ? editingCover : "/lake.webp"}
        referrerPolicy="no-referrer"
        alt={
          film
            ? "A camper van on a winding coastal cliff highway at blue-hour sunset"
            : "A hiker in a red jacket standing near the left third beside a calm alpine lake and misty peaks"
        }
        onError={(e) => {
          const fallback = film ? "/coast.webp" : photoFallback;
          if (!e.currentTarget.src.endsWith(fallback)) e.currentTarget.src = fallback;
        }}
      />
      {film ? (
        <div className="nle-timeline" aria-hidden="true">
          <div className="nle-ruler">
            <span>Illustrative timeline</span>
            <span>02:30</span>
            <span className="nle-timecode">{lesson.timestamp}</span>
          </div>
          <div className="nle-track">
            <span className="nle-clip nle-v1">A-roll · Coast</span>
            <span className="nle-clip nle-v2">B-roll · Sunset</span>
            <span className="nle-clip nle-v3">Color grade</span>
          </div>
          <div className="nle-track nle-audio-row">
            <span className="nle-clip nle-a1" />
            <span className="nle-clip nle-a2" />
          </div>
          <i className="nle-playhead" />
        </div>
      ) : (
        <div aria-hidden="true" className="thirds">
          <span className="thirds-badge">Rule of thirds · {lesson.timestamp}</span>
        </div>
      )}
    </figure>
  );
}
