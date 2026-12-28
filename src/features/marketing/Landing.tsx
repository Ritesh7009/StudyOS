import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, BookOpen, Check, Circle, FileCode2, NotebookPen, PlayCircle } from "lucide-react";
import { Logo, Theme } from "../../components/ui/common";
import { Button } from "../../components/ui/button";
import { useAuth } from "../../services/api";
import LegalModal, { type LegalTopic } from "./LegalModal";
import { courseNames, courses, subjects, type Subject } from "./sample";
import { Scene } from "./Scene";
import "./landing.css";

function CodeSample({ code }: { code: string }) {
  return (
    <pre className="sample-code"><code>
      {code.split("\n").map((line, index) => (
        <span className="sample-line" key={index}>
          <span aria-hidden="true">{index + 1}</span>
          <span>{line.split(/(f?"[^"]*"|\b(?:def|return|with|as|import|for|in|yield|print|open|range|next)\b)/g)
            .map((token, i) => i % 2 === 0 ? token :
              <span key={i} className={token.includes('"') ? "literal" : "keyword"}>{token}</span>)}</span>
        </span>
      ))}
    </code></pre>
  );
}

export default function Landing() {
  const signedIn = useAuth(s => Boolean(s.user));
  const [legal, setLegal] = useState<LegalTopic | null>(null);
  const [subject, setSubject] = useState<Subject>("editing");
  const lessons = courses[subject][0].lessons;
  const [index, select] = useState(1);
  const [revealed, reveal] = useState(false);
  const lesson = lessons[index];
  const demo = "/demo?subject=" + subject + "&lesson=" + lesson.id;

  return (
    <div className="lp-shell welcome">
      <a className="welcome-skip" href="#content">Skip to content</a>
      <header className="lp-nav">
        <div className="lp-nav-inner">
          <Link to="/welcome" aria-label="Currio home"><Logo /></Link>
          <nav aria-label="Landing navigation">
            <a href="#lesson">Sample lesson</a>
            <a href="#workflow">How it works</a>
          </nav>
          <div className="welcome-actions">
            <Theme />
            {!signedIn && <Link to="/login">Sign in</Link>}
            <Button asChild><Link to={signedIn ? "/" : "/signup"}>{signedIn ? "Open workspace" : "Get started"}</Link></Button>
          </div>
        </div>
      </header>
      <main id="content" tabIndex={-1}>
        <section className="intro">
          <h1>Turn a YouTube playlist<br /> into a course <em>you can finish.</em></h1>
          <p>Bring your tutorials, articles, and notes together. Put lessons in order and pick up where you left off.</p>
          <div className="welcome-actions">
            <Button asChild><Link to={signedIn ? "/courses/import?method=playlist" : "/signup"}>
              {signedIn ? "Start with a link" : "Build your course"} <ArrowRight />
            </Link></Button>
            <Link to={demo}><PlayCircle /> Interactive demo</Link>
          </div>
        </section>

        <div className="subject-picker" role="group" aria-label="Try a sample course">
          {(Object.keys(subjects) as Subject[]).map(key => (
            <button key={key} aria-pressed={key === subject} onClick={() => {
              setSubject(key);
              select(key === "editing" ? 1 : key === "photo" ? 0 : 2);
              reveal(false);
            }}>{subjects[key]}</button>
          ))}
        </div>
        <section id="lesson" aria-label={courseNames[subject]}>
          <header><BookOpen /> {courseNames[subject]} <small>Sample course</small></header>
          <div className="sample-grid">
            <div className="sample-outline">
              <h2>Lessons</h2>
              {lessons.map((item, i) => (
                <button key={item.id} aria-pressed={index === i}
                  onClick={() => { select(i); reveal(false); }}>
                  {index === i ? <PlayCircle /> : <Circle />}
                  <span>{item.title}</span><small>{item.duration}</small>
                </button>
              ))}
            </div>
            <div className="sample-reader" aria-live="polite">
              {lesson.code ? (
              <div className="sample-editor">
                <div><FileCode2 /> {["greetings", "squares", "config"][index]}.py</div>
                <CodeSample code={lesson.code} />
              </div>
              ) : <Scene key={lesson.id} subject={subject} lesson={lesson} />}
              <aside key={lesson.id + "-note"}>
                <h2><NotebookPen /> Lesson note</h2>
                <time dateTime={"PT" + Number(lesson.timestamp.slice(0, 2)) + "M" + lesson.timestamp.slice(3) + "S"}>{lesson.timestamp}</time>
                <p>{lesson.note}</p>
                <Link to={demo}>Try this lesson <ArrowRight /></Link>
              </aside>
            </div>
          </div>
          <div className="next-step">
            {index < lessons.length - 1 ? (
              <button onClick={() => { select(index + 1); reveal(false); }}>
                Up next · {lessons[index + 1].title} <ArrowRight />
              </button>
            ) : <Link to={demo}>Continue in the demo <ArrowRight /></Link>}
          </div>
        </section>

        <section id="workflow">
          <div className="story">
            <div>
              <h2>Keep the lessons you need.</h2>
              <p>Combine videos from different playlists, skip repeats, and arrange the rest into modules. Try building your own module from five sample lessons.</p>
              <Link to={"/demo?organize=1&subject=" + subject}>Organize a sample playlist <ArrowRight /></Link>
            </div>
            <div className="sample-list">
              <h3>{courseNames[subject]}</h3>
              {lessons.map(item => <div key={item.id}><Check />{item.title}<small>{item.duration}</small></div>)}
            </div>
          </div>
          <div className="story">
            <div>
              <h2>Revisit the tricky parts.</h2>
              <p>Turn a timestamped note into a flashcard. Try recalling the answer before checking your note.</p>
            </div>
            <div className="recall">
              <small>{lesson.title} · {lesson.timestamp}</small>
              <h3>{lesson.question}</h3>
              {revealed && <p>{lesson.note}</p>}
              <button aria-expanded={revealed} onClick={() => reveal(!revealed)}>
                {revealed ? "Hide answer" : "Show answer"}
              </button>
            </div>
          </div>
        </section>
      </main>
      <footer>
        <Logo />
        <button onClick={() => setLegal("privacy")}>Privacy Policy</button>
        <button onClick={() => setLegal("terms")}>Terms of Use</button>
        <button onClick={() => setLegal("contact")}>Contact &amp; Feedback</button>
      </footer>
      {legal && <LegalModal topic={legal} close={() => setLegal(null)} />}
    </div>
  );
}
