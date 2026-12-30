// Only group adjacent titles. A repeated prefix later in the playlist starts another chapter.
export function suggestChapters(titles: string[]) {
  const groups: { title: string; indexes: number[] }[] = [];
  let current = "Introduction";
  titles.forEach((title,index) => {
    const chapter = title.match(/^(?:chapter|section|module|unit)\s*\d+/i)?.[0];
    const prefix = title.replace(/^\s*(?:lesson|video|part)?\s*#?\d+[.)\s:-]+/i,"")
      .split(/\s+[-–—|]\s+|:\s+/);
    if (chapter) current = chapter;
    else if (prefix.length > 1 && prefix[0].length > 1) current = prefix[0].trim().slice(0,100);
    const last = groups.at(-1);
    if (last?.title.toLowerCase() === current.toLowerCase()) last.indexes.push(index);
    else groups.push({title:current,indexes:[index]});
  });
  return groups;
}
