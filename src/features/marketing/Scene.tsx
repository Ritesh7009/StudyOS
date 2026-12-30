import editingCover from "../../assets/images/course_cover_editing_1798464870876.webp";
import photoFallback from "../../assets/images/course_cover_photo_1798464870222.webp";
import type { DemoLesson, Subject } from "./sample";
import "./scene.css";

export function Scene({ subject, lesson }: { subject: Subject; lesson: DemoLesson }) {
  if (subject === "math") {
    return (
      <figure className={"scene scene-math scene-" + lesson.id}>
        <svg viewBox="0 0 640 360" className="w-full h-full block bg-[#faf7f2]" role="img" aria-label="Coordinate plane showing a linear function f(x) = 1.5x + 0.5">
          <g stroke="#e7e1d7" strokeWidth="1">
            {[80, 160, 240, 320, 400, 480, 560].map((x) => (
              <line key={x} x1={x} y1={0} x2={x} y2={360} />
            ))}
            {[60, 120, 180, 240, 300].map((y) => (
              <line key={y} x1={0} y1={y} x2={640} y2={y} />
            ))}
          </g>
          <line x1={320} y1={16} x2={320} y2={344} stroke="#858580" strokeWidth="1.5" />
          <line x1={24} y1={210} x2={616} y2={210} stroke="#858580" strokeWidth="1.5" />
          <line x1={80} y1={310} x2={560} y2={70} stroke="#4338ca" strokeWidth="3" strokeLinecap="round" />
          <circle cx={320} cy={190} r={5} fill="#4338ca" />
          <circle cx={420} cy={140} r={5} fill="#111111" />
          <line x1={320} y1={190} x2={420} y2={190} stroke="#b45309" strokeWidth="2" strokeDasharray="5 4" />
          <line x1={420} y1={190} x2={420} y2={140} stroke="#15803d" strokeWidth="2" strokeDasharray="5 4" />
          <text x={358} y={208} fill="#b45309" fontSize="13" fontFamily="JetBrains Mono Variable, monospace">Δx = 1</text>
          <text x={430} y={170} fill="#15803d" fontSize="13" fontFamily="JetBrains Mono Variable, monospace">Δy = m</text>
          <text x={42} y={48} fill="#111111" fontSize="16" fontFamily="Newsreader, Georgia, serif">f(x) = mx + b · {lesson.timestamp}</text>
        </svg>
      </figure>
    );
  }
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
