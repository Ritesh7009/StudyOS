import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, BookOpen, Check, Circle, FileCode2, NotebookPen, PlayCircle } from "lucide-react";
import { Logo, Theme } from "../../components/ui/common";
import { Button } from "../../components/ui/button";
import { useAuth } from "../../services/api";
import LegalModal, { type LegalTopic } from "./LegalModal";
import { DEMO_MODULES } from "./sample";
import "./landing.css";

const lessons = DEMO_MODULES[0].lessons;
const questions = [
  "Does Python enforce type hints when a function runs?",
  "Why use a generator for a large sequence?",
  "What happens to the file if json.load raises an exception?",
];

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
  const [index, select] = useState(2);
  const [revealed, reveal] = useState(false);
  const lesson = lessons[index];
  const demo = "/demo?lesson=" + lesson.id;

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
            <Button asChild><Link to={signedIn ? "/" : "/signup"}>{signedIn ? "Workspace" : "Get started"}</Link></Button>
          </div>
        </div>
      </header>
      <main id="content" tabIndex={-1}>
        <section className="intro">
          <h1>Turn a YouTube playlist<br /> into a course <em>you can finish.</em></h1>
          <p>Choose your lessons, take notes as you watch, and pick up where you left off.</p>
          <div className="welcome-actions">
            <Button asChild><Link to={signedIn ? "/" : "/signup"}>
              {signedIn ? "Open workspace" : "Build your course"} <ArrowRight />
            </Link></Button>
            <Link to={demo}><PlayCircle /> Interactive demo</Link>
          </div>
        </section>

        <section id="lesson" aria-label="Sample Python course">
          <header><BookOpen /> Python foundations <small>Sample course</small></header>
          <div className="sample-grid">
            <div className="sample-outline">
              <h2>Curriculum</h2>
              {lessons.map((item, i) => (
                <button key={item.id} aria-pressed={index === i}
                  onClick={() => { select(i); reveal(false); }}>
                  {index === i ? <PlayCircle /> : <Circle />}
                  <span>{item.title}</span><small>{item.duration}</small>
                </button>
              ))}
            </div>
            <div className="sample-reader" aria-live="polite">
              <div className="sample-editor">
                <div><FileCode2 /> {["greetings", "squares", "config"][index]}.py</div>
                <CodeSample code={lesson.code} />
              </div>
              <aside>
                <h2><NotebookPen /> Lesson note</h2>
                <time dateTime={"PT" + Number(lesson.timestamp.slice(0, 2)) + "M" + lesson.timestamp.slice(3) + "S"}>{lesson.timestamp}</time>
                <p>{lesson.note}</p>
                <Link to={demo}>Open in demo <ArrowRight /></Link>
              </aside>
            </div>
          </div>
        </section>

        <section id="workflow">
          <div className="story">
            <div>
              <h2>Keep the lessons you need.</h2>
              <p>Combine videos from different playlists, skip repeats, and arrange the rest into modules. Try building your own module from five sample lessons.</p>
              <Link to="/demo?organize=1">Organize a sample playlist <ArrowRight /></Link>
            </div>
            <div className="sample-list">
              <h3>Python foundations</h3>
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
              <h3>{questions[index]}</h3>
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
