import { useState } from "react";
import { Trash2 } from "lucide-react";
import { Button } from "../../components/ui/button";
import { Icon, Loading, Modal, values } from "../../components/ui/common";
import { save, useData, remove } from "../../services/api";
import type { Item, Lesson } from "../../types";
type Exercise = Item & {
  kind: string;
  explanation: string;
  done: boolean;
  lesson_id: string;
  module_id: string;
};
export default function Practice({ lesson }: { lesson?: Lesson }) {
  const [add, set] = useState(false);
  const { data, error } = useData<Exercise[]>("practice?limit=500"),
    attempts =
      useData<{ practice_id: string; answer: string }[]>("attempts?limit=500");
  const items = data?.filter((t) =>
    lesson
      ? t.lesson_id === lesson.id ||
        (!t.lesson_id && t.module_id === lesson.module_id)
      : !t.done,
  );
  return (
    <div className="stack">
      <div className="row">
        <h3 className="grow">{lesson ? "Practice" : "Incomplete practice"}</h3>
        {lesson && <Button onClick={() => set(true)}>Add practice</Button>}
      </div>
      {!items ? (
        <Loading error={error} />
      ) : !items.length ? (
        <p>No practice tasks here yet.</p>
      ) : (
        items.map((t) => (
          <article className="card stack" key={t.id}>
            <div className="row">
              <label className="row grow">
                <input
                  type="checkbox"
                  checked={t.done}
                  onChange={() =>
                    save("practice/" + t.id, { done: !t.done }, "PATCH")
                  }
                />
                {t.title}
              </label>
              <Icon
                title="Delete practice"
                onClick={() => remove("practice/" + t.id, t.title)}
              >
                <Trash2 />
              </Icon>
            </div>
            <small>{t.kind}</small>
            {attempts.data
              ?.filter((a) => a.practice_id === t.id)
              .map((a, i) => (
                <p key={i}>{a.answer}</p>
              ))}
            <form
              className="stack"
              onSubmit={async (e) => {
                e.preventDefault();
                const f = e.currentTarget;
                if (
                  await save("attempts", {
                    practice_id: t.id,
                    answer: values(f).answer,
                  })
                )
                  f.reset();
              }}
            >
              <textarea
                name="answer"
                aria-label="Answer"
                required
                placeholder="Record your answer…"
              />
              <Button variant="secondary">Save answer</Button>
            </form>
            {t.explanation && (
              <details>
                <summary>Explanation</summary>
                {t.explanation}
              </details>
            )}
          </article>
        ))
      )}
      {lesson && add && (
        <Modal title="Add practice" close={() => set(false)}>
          <form
            className="stack"
            onSubmit={async (e) => {
              e.preventDefault();
              const { scope, ...d } = values(e.currentTarget);
              if (
                await save("practice", {
                  ...d,
                  module_id: lesson.module_id,
                  lesson_id: scope ? null : lesson.id,
                })
              )
                set(false);
            }}
          >
            <label>
              Type
              <select name="kind">
                {[
                  "Coding exercise",
                  "Short answer",
                  "Multiple choice",
                  "Reading assignment",
                  "Revision checklist",
                  "Project milestone",
                ].map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
            </label>
            <label>
              Task or question
              <textarea name="title" required />
            </label>
            <label>
              Explanation
              <textarea name="explanation" />
            </label>
            <label className="row">
              <input name="scope" type="checkbox" />
              Assign to entire module
            </label>
            <Button>Save practice</Button>
          </form>
        </Modal>
      )}
    </div>
  );
}
