import type { DemoLesson, Subject } from "./sample";
import "./scene.css";

export function Scene({ subject, lesson }: { subject: Subject; lesson: DemoLesson }) {
  const film = subject === "editing";
  return (
    <figure className={"scene scene-" + lesson.id}>
      <img src={film ? "/coast.webp" : "/lake.webp"}
        alt={film ? "A camper van on a coastal road at sunset" : "A hiker facing a mountain lake at dawn"} />
      {film ? (
        <div className="cut-tracks" aria-hidden="true">
          <div className="frames" />
          <div className="wave" />
          <i />
        </div>
      ) : <div aria-hidden="true" className="thirds" />}
    </figure>
  );
}
