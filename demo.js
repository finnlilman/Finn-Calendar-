/* Test copy only: fills an empty planner with sample tasks so there's something to try. */
window.PLANNER_DEMO = function () {
  const t = new Date(); t.setHours(0, 0, 0, 0);
  const K = n => { const d = new Date(t); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  let n = 1; const id = () => Date.now() * 10 + (n++);
  const X = [
    { id: id(), c: 'D', n: 'Project report', d: K(4), t: '17:00', i: 3, h: 8, det: 'Sections 3–5 still need charts.' },
    { id: id(), c: 'D', n: 'Phone bill', d: K(1), i: 2, h: .25 },
    { id: id(), c: 'D', n: 'Library books', d: K(-1), i: 2, h: .5 },
    { id: id(), c: 'D', n: 'Exam', d: K(11), t: '09:00', i: 3, h: 10, im: 1 },
    { id: id(), c: 'D', n: 'Portfolio website', d: K(80), i: 3, h: 20, g: 1, im: 1 },
    { id: id(), c: 'D', n: 'Half marathon', d: K(140), i: 3, h: 20, g: 1 },
    { id: id(), c: 'C', n: 'Study', w: [0, 2, 4], i: 3 },
    { id: id(), c: 'C', n: 'Gym', w: [1, 3, 5], i: 3 },
    { id: id(), c: 'C', n: 'Call grandma', w: [6], i: 2 },
    { id: id(), c: 'M', n: 'Laundry', i: 2, r: 1 },
    { id: id(), c: 'M', n: 'Clean kitchen', i: 1, r: 2 },
    { id: id(), c: 'M', n: 'Groceries', i: 2, r: 1 },
    { id: id(), c: 'K', n: 'Help Sam move', d: K(2), t: '10:00', i: 3 },
    { id: id(), c: 'K', n: 'Family dinner', d: K(9), t: '18:00', i: 3, im: 1 },
    { id: id(), c: 'Y', n: "Sam's birthday", md: K(5).slice(5) },
    { id: id(), c: 'O', n: 'Concert presale', d: K(3), i: 2 },
    { id: id(), c: 'N', n: 'Fix bike tire', i: 3, k: 1 },
    { id: id(), c: 'N', n: 'Return jacket', i: 2, k: 2 },
    { id: id(), c: 'N', n: 'Sort old mail', i: 1, k: 3 },
    { id: id(), c: 'N', n: 'Wash the car after rain', i: 1, k: 5, ps: 1 },
    { id: id(), c: 'N', n: 'Replace smoke detector battery', i: 2, k: 4, d: K(1) }
  ];
  const AG = [
    { id: id(), n: 'Build a radio kit', ps: 1, p: 1, pl: [K(1)], dd: [], cats: [
      { id: 1, n: 'Researching', d: 'Pick a kit and learn the basics first', t: 'Compare AM vs FM kits\nWatch a soldering tutorial' },
      { id: 2, n: 'Buying the parts', d: 'Everything needed before starting', t: 'Radio kit\nSoldering iron\nSolder' }] },
    { id: id(), n: 'Learn three songs on guitar', p: 2, pl: [], dd: [], cats: [] },
    { id: id(), n: 'Repaint the bookshelf', p: 3, pl: [], dd: [], cats: [] },
    { id: id(), n: 'Try the new hiking trail', p: 4, pl: [], dd: [], cats: [] }
  ];
  const YN = {}; YN[t.getFullYear()] = 'Sample note: anything about this year worth remembering later.';
  return { X, AG, IM: [], trash: [], YN };
};
